# Words: position, name, voice

## Position in one sentence

Fill this in with plain nouns and verbs:

> **[Name]** is a **[kind of thing]** for **[who]** who need to **[job]**. Unlike **[what they use today]**, it **[difference]**.

Check each part:

- **Kind of thing:** words the customer would type into a search box. "Invoicing app", not "financial operating system".
- **Who:** narrow enough that you could name where to find ten of them. "Small businesses" is too wide. "Bicycle repair shops with one or two staff" is not.
- **Job:** what they want done, not a feature.
- **Today:** often a spreadsheet, a notebook or a phone call, not a competitor.
- **Difference:** something a customer could check by trying the product. "Easy" and "powerful" cannot be checked. "Works without a connection" can.

This sentence is for the team. The headline comes from it but does not have to repeat it.

## Checking a name

This is a first check that finds obvious conflicts. **It is not legal advice, and a clear result does not mean the name is free to use.** Before money is spent on a name, the owner should have a trademark lawyer search it properly. Tell the owner this in your report.

First, check that the name works as a word:

- Someone who hears it once can spell it, and someone who reads it can say it.
- It does not mean something unfortunate in the languages of the main markets.
- It is not simply the product category, which is hard to search for and hard to protect.
- It still fits if the product adds a second feature or country.

Then look it up. Search the exact name, a version that sounds the same, and its main word alone.

| Where | Link | What to look for |
|---|---|---|
| Web search | any search engine, name plus the product category | A company doing something similar |
| Domains | [ICANN lookup](https://lookup.icann.org/) | Whether the domain is registered, and since when. Some country domains are only in their own registry's lookup |
| npm | [npm search](https://www.npmjs.com/) or `npm view <name>` | Taken or very similar names. See the [naming rules](https://docs.npmjs.com/package-name-guidelines) |
| Other registries | [PyPI](https://pypi.org/) and others the product will publish to | The same |
| Code hosts, app stores, social networks | their own search | The account name you would want |
| United States | [USPTO trademark search](https://tmsearch.uspto.gov/) | Live marks for related goods or services |
| European Union and many national offices | [TMview](https://www.tmdn.org/tmview/), and [EUIPO's search page](https://www.euipo.europa.eu/en/search-ip) for its own database | The same |
| United Kingdom | [Search for a trade mark](https://www.gov.uk/search-for-trademark) | The same |
| International | [WIPO Global Brand Database](https://branddb.wipo.int/) | The same |

How to read the results:

- An identical name is not the only problem. In the United States, marks can conflict when they are similar in sound, look or meaning **and** the goods or services are related ([USPTO on likelihood of confusion](https://www.uspto.gov/trademarks/search/likelihood-confusion)). Other countries have their own tests.
- Unregistered names can also have rights in some countries, so the web search matters.
- npm asks that an unscoped name is not spelled like an existing package. A scope such as `@company/tool` avoids most of this.
- Do not buy a domain, register an account or reserve a package. Those cost money or make a public claim. List them for the owner.

Record the result in a few words: "Checked on [date]: domain free, npm taken, USPTO has a live mark for related software". A finding like that last one goes to the owner before any logo is drawn.

If the owner wants new name ideas, offer about eight, from different sources: a plain description, a word from the customer's trade, a short invented word, two words joined. Check them before you show them and drop those with obvious conflicts.

## Voice

Write three rules. Each has a do and a don't from this product, because an adjective alone ("friendly") tells a writer nothing.

| Rule | Do | Don't |
|---|---|---|
| Say what happens | "We send the invoice on the 1st." | "Automate your billing workflow." |
| Use the customer's words | "Repairs waiting for parts" | "Pending work-order entities" |
| Be exact about limits | "Free for up to 3 people." | "Free for small teams." |
| Own the problem | "We could not save your changes. Try again." | "Oops! Something went wrong." |
| No pressure | "You can cancel in Settings." | "Don't miss out!" |

These are examples of the form. Replace them with the product's own. Also decide:

- how the product refers to itself and to the reader ("we" and "you", or neither)
- sentence case or title case in headings and buttons: choose one, and sentence case if unsure
- spelling (British or American), and date, number and currency formats
- words never used: the empty ones of this field, and words the owner dislikes

The voice stays the same everywhere, but the tone follows the moment. An error, a payment and a deletion are no place for jokes.

## Headlines

- Say what the visitor gets or what the thing is. A stranger should be able to say what the product does after reading the headline and the line under it.
- Aim for 3 to 10 words. Check the line breaks at 390 pixels wide, and avoid a last line of one short word.
- Use one idea. Move the second idea to the line under it.
- Swap in a competitor's name. If the headline is still true, make it more specific.
- Avoid patterns that fit any product: "X, reimagined", "The future of X", "Not just X, but Y", three single words with full stops.
- Write five, choose one, and keep the runner-up for the share image.

## Button labels

- Start with a verb and name the result: "Book a repair", "Download the report". Avoid "Submit", "Learn more" and "Click here".
- Keep it to 1 to 4 words, so it stays on one line on a phone and in a longer language.
- Use the same words for the same action everywhere. If the header says "Book a repair", the footer does not say "Get started".
- The label must match what happens next. "Start free" must not open a payment form without saying so.
- A destructive action names the thing: "Delete project", with "Keep project" beside it, not "OK" and "Cancel".

## Claims

A claim about speed, savings, security, customers or ratings needs evidence the owner can show. Write the claim and its source in `DESIGN.md`. If there is no source, describe what the product does instead: "Encrypted backups every night" needs only to be true, while "the most secure" needs proof you will not have. Quotes and customer logos need permission from the people they belong to.
