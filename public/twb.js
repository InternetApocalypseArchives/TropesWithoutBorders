"use strict";

const rulesContainer = document.getElementById("search-rules");
const addRuleBtn = document.getElementById("add-rule");
const searchBtn = document.getElementById("run-search");
const status = document.getElementById("search-status");
const resultsContainer = document.getElementById("search-results");

// Where the search API lives.
// "" = same site (use this when the page is served by the Worker itself).
//   "https://twbworks.nene-linden.workers.dev"
const API_BASE = "";

const DISPLAY_LIMIT = 50;
const TAG_MAX_WORDS = 300;

const AO3_WARNING_TERMS = new Set([
    "creator chose not to use archive warnings",
    "choose not to use archive warnings",
    "no archive warnings apply",
    "graphic depictions of violence",
    "major character death",
    "rape/non-con",
    "underage",
    "underage sex"
]);


let ready = false;

const STORAGE_PREFIX = "tropes-without-borders:v1:";
const SAVED_SEARCHES_KEY = STORAGE_PREFIX + "saved-searches";
const LAST_SEARCH_KEY = STORAGE_PREFIX + "last-search";

const VALID_SEARCH_TYPES = new Set(["all", "any", "exact", "not"]);

// Separate feedback so saving does not overwrite the results count.
const savedSearchControls = document.createElement("details");

savedSearchControls.className = "saved-search-controls";
savedSearchControls.setAttribute("aria-label", "Saved searches");

savedSearchControls.innerHTML = `
    <summary>Saved searches</summary>

    <div class="saved-search-content">
        <button type="button" id="save-current-search">
            Save this search
        </button>

        <label for="saved-search-select">
            Choose a saved search
        </label>

        <select id="saved-search-select">
            <option value="">Choose a saved search…</option>
        </select>

        <div class="saved-search-buttons">
            <button type="button" id="load-saved-search" disabled>
                Run
            </button>

            <button type="button" id="delete-saved-search" disabled>
                Delete
            </button>
        </div>

        <p class="saved-search-note">
            Saved in this browser only. Clearing this site's
            browser data removes saved searches.
        </p>

        <p id="saved-search-message" role="status"></p>
    </div>
`;

// Two-column layout: search controls on the left,
// saved searches in their own panel on the right.
const searchLayout = document.createElement("div");
searchLayout.className = "search-layout";

const mainSearchControls = document.createElement("div");
mainSearchControls.className = "main-search-controls";

const searchActions = document.createElement("div");
searchActions.className = "search-actions";

// Shuffle and Reset belong with the current search.
const shuffleResultsButton = document.createElement("button");
shuffleResultsButton.type = "button";
shuffleResultsButton.id = "shuffle-results";
shuffleResultsButton.textContent = "Shuffle Results";

shuffleResultsButton.disabled = true;

const resetCurrentSearchButton = document.createElement("button");
resetCurrentSearchButton.type = "button";
resetCurrentSearchButton.id = "reset-search";
resetCurrentSearchButton.textContent = "Reset";

// Insert the layout where the search fields currently begin.
rulesContainer.before(searchLayout);

// Move the existing search fields and buttons into the left column.
searchActions.append(
    addRuleBtn,
    searchBtn,
    shuffleResultsButton,
    resetCurrentSearchButton
);

mainSearchControls.append(rulesContainer, searchActions);

// Filters that apply to the whole search (above the rule fields).
const FILTERS_KEY = STORAGE_PREFIX + "filters";

const filterRow = document.createElement("div");
filterRow.className = "search-filters";

filterRow.innerHTML = `
    <details class="filter-ratings" id="word-count-filter">
        <summary id="word-count-summary">Word Count</summary>
        <fieldset class="filter-range">
            <legend class="visually-hidden">Word Count</legend>
            <label>Min <input type="number" id="words-min" min="0" step="1" placeholder="e.g. 10000"></label>
            <label>Max <input type="number" id="words-max" min="0" step="1" placeholder="e.g. 15000"></label>
        </fieldset>
    </details>

    <details class="filter-ratings" id="published-filter">
        <summary id="published-summary">Published</summary>
        <fieldset class="filter-range">
            <legend class="visually-hidden">Published</legend>
            <label>From <input type="date" id="published-from"></label>
            <label>To <input type="date" id="published-to"></label>
        </fieldset>
    </details>

    <details class="filter-languages" id="language-filter">
        <summary id="language-summary">Language</summary>
        <div id="language-options" class="filter-options-list">Loading languages…</div>
    </details>
    
    <details class="filter-ratings" id="content-rating-filter">
        <summary id="content-rating-summary">Content Rating</summary>
        <fieldset>
            <legend class="visually-hidden">Content Rating</legend>
            <label><input type="checkbox" name="content-rating" value="General Audiences"> General Audiences</label>
            <label><input type="checkbox" name="content-rating" value="Teen and Up Audiences"> Teen and Up Audiences</label>
            <label><input type="checkbox" name="content-rating" value="Mature"> Mature</label>
            <label><input type="checkbox" name="content-rating" value="Explicit"> Explicit</label>
            <label><input type="checkbox" name="content-rating" value="Not Rated"> Not Rated</label>
            <label><input type="checkbox" name="content-rating" value="K"> K</label>
            <label><input type="checkbox" name="content-rating" value="K+"> K+</label>
            <label><input type="checkbox" name="content-rating" value="T"> T</label>
            <label><input type="checkbox" name="content-rating" value="M"> M</label>
            <label><input type="checkbox" name="content-rating" value="G"> G</label>
            <label><input type="checkbox" name="content-rating" value="PG"> PG</label>
            <label><input type="checkbox" name="content-rating" value="PG-13"> PG-13</label>
            <label><input type="checkbox" name="content-rating" value="R"> R</label>
            <label><input type="checkbox" name="content-rating" value="NC-17"> NC-17</label>
        </fieldset>
    </details>

    <details class="filter-ratings filter-warnings">
        <summary id="warning-summary">Archive Warnings</summary>
        <fieldset id="warning-options">
            <legend class="visually-hidden">Archive Warnings</legend>
        </fieldset>
    </details>

    <details class="filter-ratings" id="publisher-filter">
        <summary id="publisher-summary">Publisher</summary>
        <fieldset>
            <legend class="visually-hidden">Publisher</legend>
            <label><input type="checkbox" name="publisher" value="ao3"> AO3</label>
            <label><input type="checkbox" name="publisher" value="ffnet"> FFnet</label>
        </fieldset>
    </details>

    <div class="filter-toggles">
        <label class="filter-crossovers">
            Exclude crossovers
            <input type="checkbox" id="exclude-crossovers">
        </label>

        <label class="filter-crossovers">
            OTP: True
            <input type="checkbox" id="only-searched-ship">
        </label>
    </div>
`;

// One Any / Include / Exclude menu per warning. Keys must match the Worker.
const WARNING_FILTERS = {
    cntw:     "Creator chose not to use archive warnings",
    none:     "No archive warnings apply",
    violence: "Graphic depictions of violence",
    death:    "Major character death",
    noncon:   "Rape/Non-Con",
    underage: "Underage sex"
};

const warningSummary = filterRow.querySelector("#warning-summary");

const warningSelects = Object.entries(WARNING_FILTERS).map(([key, text]) => {
    const label = document.createElement("label");
    const select = document.createElement("select");
    select.dataset.warning = key;
    select.add(new Option("Any", ""));
    select.add(new Option("Include", "include"));
    select.add(new Option("Exclude", "exclude"));
    select.addEventListener("change", updateWarningSummary);
    label.append(select, ` ${text}`);
    filterRow.querySelector("#warning-options").appendChild(label);
    return select;
});

function updateWarningSummary() {
    const n = warningSelects.filter(s => s.value).length;
    warningSummary.textContent = n ? `Archive Warnings (${n} selected)` : "Archive Warnings";
}

function getWarningFilters() {
    return Object.fromEntries(warningSelects
        .filter(s => s.value)
        .map(s => [s.dataset.warning, s.value]));
}

mainSearchControls.prepend(filterRow);

const excludeCrossoversBox = filterRow.querySelector("#exclude-crossovers");
const onlySearchedShipBox = filterRow.querySelector("#only-searched-ship");

// Sit the two checkboxes on their own line: below the dropdowns, above "Search for".
filterRow.after(filterRow.querySelector(".filter-toggles"));
const publisherBoxes = [...filterRow.querySelectorAll('input[name="publisher"]')];
const publisherSummary = filterRow.querySelector("#publisher-summary");

function updatePublisherSummary() {
    const n = publisherBoxes.filter(b => b.checked).length;
    publisherSummary.textContent = n ? `Publisher (${n} selected)` : "Publisher";
}
publisherBoxes.forEach(b => b.addEventListener("change", updatePublisherSummary));

// The API takes one value. None or both checked means "all".
function selectedPublisher() {
    const checked = publisherBoxes.filter(b => b.checked);
    return checked.length === 1 ? checked[0].value : "all";
}
const publishedFromInput = filterRow.querySelector("#published-from");
const publishedToInput = filterRow.querySelector("#published-to");
const wordsMinInput = filterRow.querySelector("#words-min");
const wordsMaxInput = filterRow.querySelector("#words-max");
const ratingBoxes = [...filterRow.querySelectorAll('input[name="content-rating"]')];
const ratingSummary = filterRow.querySelector("#content-rating-summary");

function updateRatingSummary() {
    const n = ratingBoxes.filter(b => b.checked).length;
    ratingSummary.textContent = n ? `Content Rating (${n} selected)` : "Content Rating";
}
ratingBoxes.forEach(b => b.addEventListener("change", updateRatingSummary));

// Show when a closed Word Count or Published section is still filtering.
const wordCountSummary = filterRow.querySelector("#word-count-summary");
const publishedSummary = filterRow.querySelector("#published-summary");

function updateRangeSummaries() {
    wordCountSummary.textContent =
        wordsMinInput.value || wordsMaxInput.value ? "Word Count (set)" : "Word Count";
    publishedSummary.textContent =
        publishedFromInput.value || publishedToInput.value ? "Published (set)" : "Published";
}
[wordsMinInput, wordsMaxInput, publishedFromInput, publishedToInput]
    .forEach(input => input.addEventListener("input", updateRangeSummaries));

const languageSummary = filterRow.querySelector("#language-summary");
const languageOptions = filterRow.querySelector("#language-options");
let selectedLanguages = new Set();

function updateLanguageSummary() {
    const n = selectedLanguages.size;
    languageSummary.textContent = n ? `Language (${n} selected)` : "Language";
}

function syncLanguageBoxes() {
    languageOptions.querySelectorAll("input").forEach(box => {
        box.checked = selectedLanguages.has(box.value);
    });
    updateLanguageSummary();
}

languageOptions.addEventListener("change", event => {
    const box = event.target;
    if (!box.matches("input")) return;
    if (box.checked) selectedLanguages.add(box.value);
    else selectedLanguages.delete(box.value);
    updateLanguageSummary();
});

function languageLabel(value) {
    try {
        return new Intl.DisplayNames(["en"], { type: "language" }).of(value) || value;
    } catch {
        return value;
    }
}

async function loadLanguages() {
    try {
        const response = await fetch(`${API_BASE}/api/languages`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();

        const items = data.languages
            .map(l => ({ value: l.name, label: languageLabel(l.name), n: l.n }))
            .sort((a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" }));

        languageOptions.replaceChildren();
        for (const item of items) {
            const label = document.createElement("label");
            const box = document.createElement("input");
            box.type = "checkbox";
            box.value = item.value;
            label.append(box, ` ${item.label} (${item.n.toLocaleString()})`);
            languageOptions.appendChild(label);
        }
        syncLanguageBoxes();
    } catch (error) {
        console.warn("Could not load languages:", error);
        languageOptions.textContent = "Languages could not be loaded.";
    }
}

function getCurrentFilters() {
    return {
        languages: [...selectedLanguages],
        warnings: getWarningFilters(),
        excludeCrossovers: excludeCrossoversBox.checked,
        onlySearchedShip: onlySearchedShipBox.checked,
        publisher: selectedPublisher(),
        publishedFrom: publishedFromInput.value,
        publishedTo: publishedToInput.value,
        wordsMin: wordsMinInput.value,
        wordsMax: wordsMaxInput.value,
        contentRatings: ratingBoxes.filter(b => b.checked).map(b => b.value)};
}

function restoreFilters(filters) {
    const text = v => (typeof v === "string" ? v : "");
    excludeCrossoversBox.checked = filters?.excludeCrossovers === true;
    onlySearchedShipBox.checked = filters?.onlySearchedShip === true;
    publisherBoxes.forEach(b => { b.checked = b.value === filters?.publisher; });
    updatePublisherSummary();
    publishedFromInput.value = text(filters?.publishedFrom);
    publishedToInput.value = text(filters?.publishedTo);
    wordsMinInput.value = text(filters?.wordsMin);
    wordsMaxInput.value = text(filters?.wordsMax);
    updateRangeSummaries();
    const saved = Array.isArray(filters?.contentRatings) ? filters.contentRatings : [];
    ratingBoxes.forEach(b => { b.checked = saved.includes(b.value); });
    updateRatingSummary();

    warningSelects.forEach(s => {
        const mode = filters?.warnings?.[s.dataset.warning];
        s.value = mode === "include" || mode === "exclude" ? mode : "";
    });
    updateWarningSummary();

    selectedLanguages = new Set(
        Array.isArray(filters?.languages)
            ? filters.languages.filter(v => typeof v === "string")
            : []
    );
    syncLanguageBoxes();
}

// Keep the main search controls in the search layout.
searchLayout.append(mainSearchControls);

// Put saved searches immediately above the record-count message.
status.before(savedSearchControls);


const saveSearchBtn = document.getElementById("save-current-search");
const shuffleBtn = document.getElementById("shuffle-results");
const resetSearchBtn = document.getElementById("reset-search");

shuffleBtn.hidden = true;
resetSearchBtn.hidden = true;



const savedSearchSelect = document.getElementById("saved-search-select");
const loadSavedSearchBtn = document.getElementById("load-saved-search");
const deleteSavedSearchBtn = document.getElementById("delete-saved-search");
const savedSearchMessage = document.getElementById("saved-search-message");

function readStoredJSON(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
        console.warn("Could not read browser storage:", error);
        savedSearchMessage.textContent =
            "Saved searches could not be read. Browser storage " +
            "may be blocked or the stored data may be damaged.";
        return fallback;
    }
}

function writeStoredJSON(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
        return true;
    } catch (error) {
        console.warn("Could not save to browser storage:", error);
        savedSearchMessage.textContent =
            "Could not save in this browser. Storage may be " +
            "blocked or full. Searching will still work.";
        return false;
    }
}

// Keep only valid, nonempty rules from stored data.
function validateRules(value) {
    if (!Array.isArray(value)) return [];

    return value
        .filter(rule =>
            rule &&
            typeof rule === "object" &&
            VALID_SEARCH_TYPES.has(rule.type) &&
            typeof rule.query === "string"
        )
        .map(rule => ({
            type: rule.type,
            query: rule.query.trim()
        }))
        .filter(rule => rule.query);
}

// Preserve capitalization for restoring the visible controls.
function getCurrentRules() {
    return [...rulesContainer.querySelectorAll(".search-rule")]
        .map(row => ({
            type: row.querySelector(".search-type").value,
            query: row.querySelector(".search-value").value.trim()
        }))
        .filter(rule => rule.query);
}

function restoreRules(rules) {
    rulesContainer.replaceChildren();

    for (const rule of rules) {
        const row = addSearchRule();
        row.querySelector(".search-type").value = rule.type;
        row.querySelector(".search-value").value = rule.query;
    }

    if (!rules.length) {
        addSearchRule();
    }
}

const storedSearches = readStoredJSON(SAVED_SEARCHES_KEY, []);

let savedSearches = Array.isArray(storedSearches)
    ? storedSearches
        .filter(search =>
            search &&
            typeof search.name === "string" &&
            search.name.trim()
        )
        .map(search => ({
            name: search.name.trim(),
            rules: validateRules(search.rules)
        }))
        .filter(search => search.rules.length)
    : [];

function updateSavedSearchButtons() {
    const hasSelection = savedSearchSelect.value !== "";
    loadSavedSearchBtn.disabled = !ready || !hasSelection;
    deleteSavedSearchBtn.disabled = !hasSelection;
}

function refreshSavedSearchMenu(selectedIndex = "") {
    savedSearchSelect.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Choose a saved search…";
    savedSearchSelect.appendChild(placeholder);

    savedSearches.forEach((search, index) => {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = search.name;
        savedSearchSelect.appendChild(option);
    });

    savedSearchSelect.value = String(selectedIndex);
    updateSavedSearchButtons();
}

function saveCurrentSearch() {
    const rules = getCurrentRules();

    if (!rules.length) {
        savedSearchMessage.textContent =
            "Enter at least one search term before saving.";
        return;
    }

    const answer = window.prompt("Name this search:");
    if (answer === null) return;

    const name = answer.trim();

    if (!name) {
        savedSearchMessage.textContent =
            "Please give the search a name.";
        return;
    }

    const existingIndex = savedSearches.findIndex(search =>
        search.name.toLowerCase() === name.toLowerCase()
    );

    if (
        existingIndex !== -1 &&
        !window.confirm(`Replace the saved search "${name}"?`)
    ) {
        return;
    }

    const nextSearches = [...savedSearches];
    const search = { name, rules };
    let selectedIndex;

    if (existingIndex === -1) {
        selectedIndex = nextSearches.length;
        nextSearches.push(search);
    } else {
        selectedIndex = existingIndex;
        nextSearches[existingIndex] = search;
    }

    if (!writeStoredJSON(SAVED_SEARCHES_KEY, nextSearches)) return;

    savedSearches = nextSearches;
    refreshSavedSearchMenu(selectedIndex);
    savedSearchMessage.textContent = `Saved "${name}".`;
}

function loadSelectedSearch() {
    if (!ready || savedSearchSelect.value === "") return;

    const search = savedSearches[Number(savedSearchSelect.value)];
    if (!search) return;

    restoreRules(search.rules);
    runSearch();

    savedSearchMessage.textContent = `Loaded "${search.name}".`;
}

function deleteSelectedSearch() {
    if (savedSearchSelect.value === "") return;

    const index = Number(savedSearchSelect.value);
    const search = savedSearches[index];
    if (!search) return;

    if (!window.confirm(`Delete the saved search "${search.name}"?`)) {
        return;
    }

    const nextSearches = savedSearches.filter((_, i) => i !== index);

    if (!writeStoredJSON(SAVED_SEARCHES_KEY, nextSearches)) return;

    savedSearches = nextSearches;
    refreshSavedSearchMenu();
    savedSearchMessage.textContent = `Deleted "${search.name}".`;
}

// Convert strings, arrays, and missing fields into searchable text.
function fieldText(value) {
    if (value == null) return "";

    if (Array.isArray(value)) {
        return value.map(fieldText).join(" ");
    }

    if (typeof value === "object") {
        return Object.values(value).map(fieldText).join(" ");
    }

    return String(value);
}

// The catalog now lives in a database behind /api/search,
// so there is nothing to download up front.
function loadBooks() {
    ready = true;
    searchBtn.disabled = false;
    updateSavedSearchButtons();

    if (getCurrentRules().length > 0) {
        runSearch();
    } else {
        status.textContent = "Enter a search to begin.";
    }
}

function addSearchRule() {
    const row = document.createElement("div");
    row.className = "search-rule";

    row.innerHTML = `
        <span class="rule-label">Search for</span>

        <select class="search-type" aria-label="Search matching method">
            <option value="all">All of these words</option>
            <option value="any">Any of these words</option>
            <option value="exact">This exact phrase</option>
            <option value="not">Does not contain</option>
        </select>

        <input
            type="text"
            class="search-value"
            placeholder="Enter a trope, ship, fandom, or author"
            aria-label="Search text"
        >

        <button
            type="button"
            class="remove-rule"
            aria-label="Remove this search field"
        >×</button>
    `;
    
    row.querySelector(".remove-rule").addEventListener("click", () => {
        // Keep at least one search row.
        if (rulesContainer.children.length > 1) {
            row.remove();
        } else {
            row.querySelector(".search-value").value = "";
        }
    });

    row.querySelector(".search-value").addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            runSearch();
        }
    });

    rulesContainer.appendChild(row);
    return row;
}

function resetSearch() {
    shuffleBtn.hidden = true;
    resetSearchBtn.hidden = true;
    savedSearchControls.open = false;
    restoreFilters(null);
    try { localStorage.removeItem(FILTERS_KEY); } catch (e) {}
  
  const rows = [...rulesContainer.querySelectorAll(".search-rule")];

    rows.forEach((row, index) => {
        // Clear the text and reset the matching method.
        row.querySelector(".search-value").value = "";
        row.querySelector(".search-type").value = "all";

        // Keep only the first row.
        if (index > 0) {
            row.remove();
        }
    });

    // Clear results and reset the saved-search selection.
    resultsContainer.replaceChildren();
    savedSearchSelect.value = "";
    updateSavedSearchButtons();

    shuffleBtn.disabled = true;
    savedSearchMessage.textContent = "";

    // Remove only the automatically remembered search.
    // Named saved searches remain untouched.
    try {
        localStorage.removeItem(LAST_SEARCH_KEY);
    } catch (error) {
        console.warn("Could not clear the remembered search:", error);

        savedSearchMessage.textContent =
            "Search cleared, but browser storage could not be updated. " +
            "Your previous search may return after refreshing.";
    }

    // Preserve loading/error messages if the catalog is not ready.
    if (ready) {
        status.textContent = "Enter a search to begin.";
    }

    rulesContainer.querySelector(".search-value").focus();
}

let searchCounter = 0;

async function runSearch() {
    if (!ready) return;

    const currentRules = getCurrentRules();

    // Remember the last executed search for the next visit or refresh.
    writeStoredJSON(LAST_SEARCH_KEY, currentRules);
        const filters = getCurrentFilters();
    writeStoredJSON(FILTERS_KEY, filters);

    resultsContainer.replaceChildren();

    if (!currentRules.length) {
        shuffleBtn.hidden = true;
        resetSearchBtn.hidden = true;
        shuffleBtn.disabled = true;
        status.textContent = "Enter at least one search term.";
        return;
    }

    shuffleBtn.hidden = false;
    resetSearchBtn.hidden = false;

    // If searches overlap, only the newest one may update the page.
    const thisSearch = ++searchCounter;

    searchBtn.disabled = true;
    status.textContent = "Searching…";

    try {
        const response = await fetch(`${API_BASE}/api/search`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
                rules: currentRules,
                excludeCrossovers: filters.excludeCrossovers,
                onlySearchedShip: filters.onlySearchedShip,
                publisher: filters.publisher,
                publishedFrom: filters.publishedFrom,
                publishedTo: filters.publishedTo,
                wordsMin: filters.wordsMin,
                wordsMax: filters.wordsMax,
                limit: DISPLAY_LIMIT,
                contentRatings: filters.contentRatings,
                languages: filters.languages,
                warnings: filters.warnings
            })
        });
        
        if (!response.ok) {
            let detail = `HTTP ${response.status}`;
            try {
                const errorBody = await response.json();
                if (errorBody?.error) detail = errorBody.error;
            } catch {}
            throw new Error(detail);
        }
        const data = await response.json();
        if (thisSearch !== searchCounter) return;

        renderResults(data.books);
        shuffleBtn.disabled = data.total < 2;

        status.textContent =
            `${data.total.toLocaleString()} matching records. ` +
            (
                data.total > DISPLAY_LIMIT
                    ? `Showing a random selection of ${DISPLAY_LIMIT}. `
                    : data.total > 0
                        ? "Showing all matches in random order."
                        : "Try changing your search terms."
            );
    } catch (error) {
        if (thisSearch !== searchCounter) return;
        console.error(error);
        status.textContent = `Search failed: ${error.message}`;
    } finally {
        if (thisSearch === searchCounter) searchBtn.disabled = false;
    }
}


function highlightSearchTerms(element) {
    const terms = [];

    for (const row of rulesContainer.querySelectorAll(".search-rule")) {
        const type = row.querySelector(".search-type").value;
        const query = row.querySelector(".search-value").value.trim();

        // Excluded terms should not be highlighted.
        if (!query || type === "not") continue;

        if (type === "exact") {
            terms.push(query);
        } else {
            terms.push(...query.split(/\s+/));
        }
    }

    const uniqueTerms = [...new Set(terms.map(term => term.toLowerCase()))]
        .sort((a, b) => b.length - a.length);

    if (!uniqueTerms.length) return;

    // Escape special characters so search terms are treated literally.
    const escapedTerms = uniqueTerms.map(term =>
        term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    );

    const pattern = new RegExp(escapedTerms.join("|"), "gi");
    const text = element.textContent;
    const fragment = document.createDocumentFragment();

    let lastIndex = 0;

    for (const match of text.matchAll(pattern)) {
        fragment.appendChild(
            document.createTextNode(text.slice(lastIndex, match.index))
        );

        const highlighted = document.createElement("strong");
        highlighted.className = "search-match";
        highlighted.textContent = match[0];
        fragment.appendChild(highlighted);

        lastIndex = match.index + match[0].length;
    }

    fragment.appendChild(
        document.createTextNode(text.slice(lastIndex))
    );

    element.replaceChildren(fragment);
}

function makeCorrectionLink(book) {
    const issuePage =
        "https://github.com/InternetApocalypseArchives/TropesWithoutBorders/issues/new";

    const storyTitle = fieldText(book.title) || "Untitled";
    const storyAuthor = fieldText(book.authors) || "Unknown author";
    const workURL = fieldText(book.identifiers?.url)
        .trim()
        .replace(/^url:\s*/i, "");

    const body = [
        `Story: ${storyTitle}`,
        `Indexed author: ${storyAuthor}`,
        `Work URL: ${workURL || "Not recorded"}`,
        "",
        "Indexed record details:",
        `Index ID: ${book.id ?? "Not recorded"}`,
        `Source record: ${book.uuid || "Not recorded"}`,
        "",
        "What needs updating?",
        "- [ ] Author information changed / work orphaned",
        "- [ ] Link no longer works",
        "- [ ] Other incorrect information",
        "",
        "Please do not include private information; this report is public."
    ].join("\n");

    const params = new URLSearchParams({
        title: `Index correction: ${storyTitle}`,
        body
    });

    const link = document.createElement("a");

    link.href = `${issuePage}?${params.toString()}`;
    link.textContent = "Report outdated information";
    link.className = "report-correction";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.title =
        "Opens a public GitHub issue form; GitHub account required.";

    return link;
}

function limitWords(text, maxWords) {
    const trimmedText = text.trim();

    if (!trimmedText) return "";

    // Find whitespace-separated words, excluding standalone tag separators.
    const wordMatches = [...trimmedText.matchAll(/\S+/g)]
        .filter(match => match[0] !== "·");

    if (wordMatches.length <= maxWords) {
        return trimmedText;
    }

    const lastWord = wordMatches[maxWords - 1];
    const cutoff = lastWord.index + lastWord[0].length;

    return trimmedText.slice(0, cutoff) + "…";
}

function renderResults(matches) {
    const fragment = document.createDocumentFragment();

    for (const book of matches) {
      
const card = document.createElement("article");
card.className = "search-result";

card.dataset.sourceFile = book._sourceFile || "";
card.dataset.catalogId = String(book.id ?? "");
card.dataset.recordUuid = book.uuid || "";


        const title = document.createElement("h2");
        title.textContent = fieldText(book.title) || "Untitled";

        const author = document.createElement("p");
        author.className = "result-authors";
        author.textContent = fieldText(book.authors) || "Unknown author";

// Keep each tag separate so we can match whole warning terms.
const allTags = (
    Array.isArray(book.tags)
        ? book.tags
        : [fieldText(book.tags)]
)
    .map(tag => fieldText(tag).trim())
    .filter(Boolean);

const warningTags = [];
const regularTags = [];

for (const tag of allTags) {
    const normalizedTag = tag.toLowerCase();

    if (AO3_WARNING_TERMS.has(normalizedTag)) {
        warningTags.push(tag);
    } else {
        regularTags.push(tag);
    }
}

// Reuse result-tags so warnings have the same font styling.
const warnings = document.createElement("p");
warnings.className = "result-tags result-warnings";

warnings.textContent = warningTags.length
    ? `Archive warnings: ${warningTags.join(" · ")}`
    : "";

// Apply the word limit only to the remaining tags.
const tags = document.createElement("p");
tags.className = "result-tags";

const fullTagText = regularTags.join(" · ");
tags.textContent = limitWords(fullTagText, TAG_MAX_WORDS);
      
      // ADDING SUMMARIES TO EACH STORY LISTING 
// Calibre stores the summary in the comments field.
// Convert any HTML formatting into readable plain text.
      
const summaryHTML = fieldText(book.comments);

const summaryDocument = new DOMParser().parseFromString(
    summaryHTML,
    "text/html"
);

// Preserve basic paragraph and line breaks.
summaryDocument.querySelectorAll("br").forEach(element => {
    element.replaceWith("\n");
});

summaryDocument.querySelectorAll("p, div, li, blockquote").forEach(element => {
    element.appendChild(document.createTextNode("\n\n"));
});

// Do not display script or stylesheet contents as summary text.
summaryDocument.querySelectorAll("script, style").forEach(element => {
    element.remove();
});

const summaryText = (summaryDocument.body.textContent || "")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const summary = document.createElement("p");
summary.className = "result-summary";
summary.textContent = summaryText || "No summary available.";

highlightSearchTerms(title);
highlightSearchTerms(author);
highlightSearchTerms(tags);

if (summaryText) {
    highlightSearchTerms(summary);
}

card.append(title, author, summary);

// Only show the warnings paragraph when a warning term was found.
if (warningTags.length) {
    card.appendChild(warnings);
}

// Avoid an empty paragraph if there are no regular tags.
if (fullTagText) {
    card.appendChild(tags);
}

// Read this story's URL identifier.
const rawURL = book.identifiers?.url;

if (typeof rawURL === "string" && rawURL.trim()) {
    // Also tolerate a value accidentally stored with a "url:" prefix.
    const cleanedURL = rawURL.trim().replace(/^url:\s*/i, "");

    try {
        const storyURL = new URL(cleanedURL);

        // Only create ordinary web links.
        if (
            storyURL.protocol === "https:" ||
            storyURL.protocol === "http:"
        ) {
            const linkParagraph = document.createElement("p");
            linkParagraph.className = "result-link";

            const storyLink = document.createElement("a");
            storyLink.href = storyURL.href;
            storyLink.textContent = storyURL.href;

            linkParagraph.appendChild(storyLink);
            card.appendChild(linkParagraph);
        }
    } catch (error) {
        console.warn(
            "Could not create a story link:",
            book.title,
            rawURL
        );      
    }
}

const correctionParagraph = document.createElement("p");
correctionParagraph.className = "result-correction";

correctionParagraph.appendChild(makeCorrectionLink(book));
card.appendChild(correctionParagraph);

      
    fragment.appendChild(card);
    }
    
    resultsContainer.appendChild(fragment);
}

addRuleBtn.addEventListener("click", () => {
    const row = addSearchRule();
    row.querySelector(".search-value").focus();
});

searchBtn.addEventListener("click", runSearch);

saveSearchBtn.addEventListener("click", saveCurrentSearch);

resetSearchBtn.addEventListener("click", resetSearch);

savedSearchSelect.addEventListener(
    "change",
    updateSavedSearchButtons
);

loadSavedSearchBtn.addEventListener("click", loadSelectedSearch);

deleteSavedSearchBtn.addEventListener(
    "click",
    deleteSelectedSearch
);

// Reuse the current search rules but create a fresh random order.
shuffleBtn.addEventListener("click", runSearch);

refreshSavedSearchMenu();

// Restore the last executed search before loading the catalog.
const lastSearch = validateRules(
    readStoredJSON(LAST_SEARCH_KEY, [])
);

restoreFilters(readStoredJSON(FILTERS_KEY, null));
loadLanguages();
restoreRules(lastSearch);
loadBooks();
