# TropesWithoutBorders
Search favorite tropes across your ships and/or fandoms at once. An independent fanfiction discoverability project.

An independent AO3 discovery project by Internet Apocalypse Archives, aka IA2.lol. IA2.lol encourages the 
archiving of born-digital materials in preparation for the internet apocalypse.

November 2026. AO3 is down and it seems like a fantastic time to archive the archive in preparation for 
the Internet apocalypse, and also to build this search tool for AO3.

https://twb.ia2.lol/

Read more about this project in the about page: https://twb.ia2.lol/about.html

To support this project, consider [contributing to its Patreon](https://www.patreon.com/cw/IA2) where the only tier is $1 a month.

Changelog:

12/18 Patreon is now up for anyone who'd like to support this project! I also researched running a
very slow CloudFlare worker to check for broken links over 18 months, and decided to backburner 
that endeavor until the entire archive is indexed, around March or April 2027. Same for an 'in libris' button count. In the meantime, if you find a broken link, click "report outdated information." It'll make you sign into github but pls feel free to use a throwaway - something like https://throwaway.io/ or things like this. Added filters: word count, published, exclude crosssovers, and Publisher (FFnet stories won't be up until January or February).

12/17 Since Cloudflare doesn't support pushes from Codeberg, regrettably I've sauntered back over to 
GitHub. Also discovered python scripts producing a lighter SQLite database of both the AO3 and FFnet 
archives I've got, than anything Calibre and its .db files were doing for me/this project, sooo yeah. 
Feelin' silly but omg how cool is it to kinda-launch?! 740k fics this month; stand by for next month 
for the next archive installment (will give me time to build out the front end).

12/13 OKAY so even just the text-only metadata of this AO3 fanfiction archive is over 2 gigs. We're in too deep 
now and we can't do JSON chunks; we need a SQLite database made of multiple calibre libraries. Moved DNS 
stuff to CloudFlare. Noticed I can see what countries have pinged ia2.lol so I had to edit the 'About' page
to share there *are* trackers now. Maybe one day I'll self-host in my garage (my dream!) so I can again 
claim no trackers or analytics :D 

12/13 Downloaded the 2016 fanfiction.net archive via Tor (and am continuing to seed it); trying to figure out an
import workflow.

11/27 Add an About page so I can format bullet points of the above content for screen readers.

11/27 Adding incomplete fanfics - nixed this idea on 11/27. It's already taking forever to import completed 
fics & I'm warming up to the idea that this index will only include completed fics... 
    
11/14 Limit visibility of tag metadata past like 300 words.

11/13/2026 Adding a way to alert me a story's information needs to be updated.

11/11/2026 Adding the fics' AO3 URLs to for access.

Save search URL capabilities - ugly but done 11/11/2026 // done-done 11/13/2026.

Making new saved search loads a miscellaneous list of results every time for fun browsing/discoverydone 11/11/2026.
