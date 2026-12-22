// Serves /api/search from the D1 (SQLite) catalog using the FTS5 index.
// Static files in ./public are served first; any request that doesn't
// match a file (like /api/search) falls through to this Worker.

const MAX_RULES = 8;
const MAX_WORDS_PER_RULE = 8;
const MAX_LIMIT = 90;          // D1 allows 100 bound parameters per query
// Sites allowed to call this API from a browser (the Worker's own pages
// don't need to be listed). Add your real domain here.
const ALLOWED_ORIGINS = new Set([
    "https://twb.ia2.lol"
]);

const VALID_TYPES = new Set(["all", "any", "exact", "not"]);

// Publisher dropdown values sent by the page -> text found in stories.url / stories.publisher
const PUBLISHER_HOSTS = {
    ao3:   "archiveofourown.org",
    ffnet: "fanfiction.net"
};

// Warning filter keys sent by the page -> names in terms (kind = 'warning'), lowercase
const WARNINGS = {
    cntw:     ["creator chose not to use archive warnings", "choose not to use archive warnings"],
    none:     ["no archive warnings apply"],
    violence: ["graphic depictions of violence"],
    death:    ["major character death"],
    noncon:   ["rape/non-con"],
    underage: ["underage", "underage sex"]
};

// true  = "war" also finds "warning" (matches the start of words)
// false = whole words only
const PREFIX_MATCH = true;

// Wrap a user word as an FTS5 string so punctuation can't break the query.
const quote = word => `"${word.replace(/"/g, '""')}"`;
const hasWordChars = word => /[\p{L}\p{N}]/u.test(word);

function ruleWords(rule) {
    return rule.query.trim().split(/\s+/)
        .filter(hasWordChars)
        .slice(0, MAX_WORDS_PER_RULE);
}

function positiveMatch(rule) {
    const words = ruleWords(rule);
    if (!words.length) return null;

    const term = w => quote(w) + (PREFIX_MATCH ? "*" : "");

    switch (rule.type) {
        case "all":   return "(" + words.map(term).join(" AND ") + ")";
        case "any":   return "(" + words.map(term).join(" OR ") + ")";
        case "exact": return quote(words.join(" "));
    }
    return null;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER_PATTERN = /^\d{1,9}$/;

function addRange(clauses, params, min, max, expr, pattern, convert, label) {
    for (const [value, op, name] of [[min, ">=", "from"], [max, "<=", "to"]]) {
        if (value === undefined || value === null || value === "") continue;
        const text = String(value).trim();
        if (!pattern.test(text)) {
            throw new Error(`Invalid ${label} (${name}): ${text}`);
        }
        clauses.push(`${expr} ${op} ?`);
        params.push(convert(text));
    }
}

function buildWhere(rules, filters) {
    const positives = [];
    const negatives = [];

    for (const rule of rules) {
        if (rule.type === "not") {
            const words = ruleWords(rule);
            if (words.length) negatives.push(quote(words.join(" ")));
        } else {
            const match = positiveMatch(rule);
            if (match) positives.push(match);
        }
    }

    if (!positives.length && !negatives.length) return null;

    let where = "s.hidden = 0";
    const params = [];

    // All positive rules are combined into one FTS query.
    if (positives.length) {
        where += " AND s.id IN (SELECT rowid FROM search WHERE search MATCH ?)";
        params.push(positives.join(" AND "));
    }

        // Each "does not contain" rule removes matching stories.
    for (const phrase of negatives) {
        where += " AND s.id NOT IN (SELECT rowid FROM search WHERE search MATCH ?)";
        params.push(phrase);
    }

    // Optional filters from the page.

    if (filters.contentRatings.length) {
        const marks = filters.contentRatings.map(() => "?").join(",");
        where += ` AND s.rating IN (${marks})`;
        params.push(...filters.contentRatings);
    }

    if (filters.languages.length) {
        const marks = filters.languages.map(() => "?").join(",");
        where += ` AND s.language IN (${marks})`;
        params.push(...filters.languages);
    }
    
    // Include: the story must have every included warning.
    // Exclude: the story must have none of the excluded warnings.
    for (const [key, names] of Object.entries(WARNINGS)) {
        const mode = filters.warnings[key];
        if (mode !== "include" && mode !== "exclude") continue;

        const marks = names.map(() => "?").join(",");
        where += ` AND s.id ${mode === "exclude" ? "NOT IN" : "IN"} (
            SELECT st.story_id FROM story_terms st
            JOIN terms t ON t.id = st.term_id
            WHERE t.kind = 'warning' AND lower(t.name) IN (${marks}))`;
        params.push(...names);
    }

    if (filters.excludeCrossovers) {
        where += " AND s.fandom_count <= 1";
    }

    const host = PUBLISHER_HOSTS[filters.publisher];
    if (host) {
        where += " AND (s.publisher LIKE ? OR s.url LIKE ?)";
        params.push(`%${host}%`, `%${host}%`);
    }

        const rangeClauses = [];
    const rangeParams = [];
    addRange(rangeClauses, rangeParams, filters.publishedFrom, filters.publishedTo,
             "substr(s.published, 1, 10)", DATE_PATTERN, t => t, "published date");
    addRange(rangeClauses, rangeParams, filters.wordsMin, filters.wordsMax,
             "s.words", NUMBER_PATTERN, Number, "word count");

    for (const clause of rangeClauses) where += ` AND ${clause}`;
    params.push(...rangeParams);

    return { where, params };
}
  
async function handleSearch(request, env) {
    let body;
    try {
        body = await request.json();
    } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const rules = (Array.isArray(body.rules) ? body.rules : [])
        .filter(r => r && VALID_TYPES.has(r.type) && typeof r.query === "string")
        .slice(0, MAX_RULES);

      const filters = {
        excludeCrossovers: body.excludeCrossovers === true,
        publisher: typeof body.publisher === "string" ? body.publisher : "all",
        publishedFrom: body.publishedFrom,
        publishedTo: body.publishedTo,
        wordsMin: body.wordsMin,
        wordsMax: body.wordsMax,
        warnings: body.warnings && typeof body.warnings === "object" ? body.warnings : {},
        contentRatings: Array.isArray(body.contentRatings)
            ? body.contentRatings.filter(r => typeof r === "string").slice(0, 20)
            : [],
        languages: Array.isArray(body.languages)
            ? body.languages.filter(r => typeof r === "string").slice(0, 30)
            : []
    };   

    let built;
    try {
        built = buildWhere(rules, filters);
    } catch (error) {
        return Response.json({ error: error.message }, { status: 400 });
    }    
    
    if (!built) return Response.json({ total: 0, books: [] });

    const limit = Math.min(Math.max(parseInt(body.limit) || 50, 1), MAX_LIMIT);
    const { where, params } = built;

    const [countResult, rowsResult] = await env.DB.batch([
        env.DB.prepare(`SELECT COUNT(*) AS n FROM stories s WHERE ${where}`)
            .bind(...params),
        env.DB.prepare(
            `SELECT s.id, s.source, s.source_id, s.url, s.title, s.summary
             FROM stories s WHERE ${where}
             ORDER BY RANDOM() LIMIT ?`
        ).bind(...params, limit)
    ]);

    const rows = rowsResult.results;

    // Fetch authors, fandoms, tags, etc. for just the stories being shown.
    const termsByStory = new Map();
    if (rows.length) {
        const placeholders = rows.map(() => "?").join(",");
        const termRows = (await env.DB.prepare(
            `SELECT st.story_id, t.kind, t.name
             FROM story_terms st JOIN terms t ON t.id = st.term_id
             WHERE st.story_id IN (${placeholders})
             ORDER BY st.story_id, st.position`
        ).bind(...rows.map(r => r.id)).all()).results;

        for (const t of termRows) {
            if (!termsByStory.has(t.story_id)) termsByStory.set(t.story_id, []);
            termsByStory.get(t.story_id).push(t);
        }
    }

    // Same record shape the front end already expects.
    const books = rows.map(row => {
        const terms = termsByStory.get(row.id) || [];
        return {
            id: row.id,
            uuid: `${row.source}:${row.source_id}`,
            title: row.title,
            authors: terms.filter(t => t.kind === "author")
                          .map(t => t.name).join(", "),
            tags: terms.filter(t => t.kind !== "author").map(t => t.name),
            comments: row.summary,
            identifiers: { url: row.url }
        };
    });

    return Response.json({ total: countResult.results[0].n, books });
}

async function handleLanguages(env) {
    const { results } = await env.DB.prepare(
        `SELECT language AS name, COUNT(*) AS n
         FROM stories
         WHERE hidden = 0 AND language IS NOT NULL AND TRIM(language) <> ''
         GROUP BY language
         ORDER BY language COLLATE NOCASE`
    ).all();

    const response = Response.json({ languages: results });
    response.headers.set("Cache-Control", "public, max-age=3600");
    return response;
}

function withCors(request, response) {
    const origin = request.headers.get("Origin");
    if (origin && ALLOWED_ORIGINS.has(origin)) {
        response.headers.set("Access-Control-Allow-Origin", origin);
        response.headers.set("Vary", "Origin");
    }
    return response;
}

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

                if (url.pathname === "/api/languages" && request.method === "GET") {
            try {
                return withCors(request, await handleLanguages(env));
            } catch (error) {
                console.error(error);
                return withCors(
                    request,
                    Response.json({ error: "Could not load languages" }, { status: 500 })
                );
            }
        }
        
        if (url.pathname === "/api/search") {
            // Browsers send an OPTIONS "preflight" before cross-site POSTs.
            if (request.method === "OPTIONS") {
                const response = new Response(null, { status: 204 });
                response.headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
                response.headers.set("Access-Control-Allow-Headers", "Content-Type");
                response.headers.set("Access-Control-Max-Age", "86400");
                return withCors(request, response);
            }

            if (request.method === "POST") {
                try {
                    return withCors(request, await handleSearch(request, env));
                } catch (error) {
                    console.error(error);
                    return withCors(
                        request,
                        Response.json({ error: "Search failed" }, { status: 500 })
                    );
                }
            }
        }

        return new Response("Not found", { status: 404 });
    }
};
