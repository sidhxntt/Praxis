<!-- construct-placeholder: temporary content, replace before release -->

# Before you announce

It works and it's deployed. Before you tell anyone, pass the gate: seven checks, the pre-launch audit, and a stranger on a phone. The first people who click are the ones who like you most. Don't spend that on a blank link preview.

## The link preview

This is what a shared link pulls from your page:

| Tag | What it should be |
|---|---|
| `og:image` | 1200 x 630, says what it is in one look |
| `og:url` | Your real domain, on https |
| `og:title` | The page title, not "Create Next App" |
| `og:description` | A one to two sentence description of what it is |

Paste your link in a DM to yourself on X, LinkedIn and WhatsApp before anyone else sees it.

## The seven checks

1. **A real domain, on https.** Done when the bare domain and www land on the same page with the lock, and nothing says vercel.app or localhost.
2. **The link preview.** Done when the DM to yourself shows your image, your title and one clear line.
3. **Analytics with two answers:** where did they come from, and did they sign up. One event on signup, one on pay, and `?utm_source=x` on every link you post.
4. **Error tracking.** Done when you throw a test error in production and it reaches your phone. A crash looks exactly like people losing interest.
5. **Privacy policy and terms.** What you collect, why, who gets it, how long you keep it. If people in the EU sign up, GDPR article 13 asks for exactly that. This is not legal advice: if you take money, get it looked at.
6. **Email that lands.** Add the SPF and DKIM records your email provider gives you, then a starter DMARC record. Gmail requires every sender to have SPF or DKIM; over 5,000 messages a day needs SPF, DKIM and DMARC.

   ```text
   _dmarc  TXT  v=DMARC1; p=none; rua=mailto:[you]@[domain]
   ```

7. **The stranger test.** Your phone, a private tab, mobile data, a new email. Sign up, get the email, pay for real, refund yourself. Then watch a friend do it without helping.

## The pre-launch audit

Claude Code can check most of the list above for you. The stranger test is still yours. Paste this into Claude Code, in your repo:

```text
you are a careful release engineer who thinks like a stranger on a phone

what i want to achieve:
i'm announcing [product] on [day] to [who]. before anyone clicks, find what a stranger would hit that's broken, slow or embarrassing, and fix or flag it

how it should feel:
the first visitor gets a page that loads fast, looks right when the link is shared and never dead-ends. i want to feel calm when i hit post

the vision:
1. read the repo and list every public route
2. check each page's title, description and og tags, and a 1200x630 og image that says what this is
3. run the app (or open [live url]), follow every internal link, list each 404, add a 404 page that links home
4. every page at 375px wide: nothing cut off, no sideways scroll, thumb-sized buttons
5. lighthouse on mobile for [home] and [signup]: note LCP, CLS, TBT and what causes them
6. look through the whole repo for secrets, keys in client code, and routes that skip auth

what i don't want:
redesigns, new features, fixes i didn't ask for. a green report for checks you didn't run. if you can't check something, say so

how:
fix the small safe ones (meta tags, og image, broken links, the 404 page), one commit each. list the rest worst first, with file and line

the goal:
it's done when every public page has a title, description and og image, no internal link 404s, a real 404 page exists, nothing scrolls sideways at 375px, the lighthouse numbers are written down with the top 3 fixes, and no secret is in the repo or the client bundle

review:
check it again as a stranger who clicked a shared link, as someone paying, and as someone trying to break it. for every line in the goal, show me the command or screenshot that proves it

subagent:
a fresh agent that never saw the work checks the goal, line by line
```

### Then run /security-review

`/security-review` reviews your branch's changes against origin's default branch, not the whole repo. Run it on the launch branch before you merge. That is why the audit prompt checks the whole repo for secrets.

Good LCP is 2.5 s or less and good CLS is 0.1 or less. Lighthouse loads the page without clicking, so TBT stands in for INP.

## The gate, one box at a time

- [ ] Domain on https, www and bare agree
- [ ] Link preview checked in 3 apps
- [ ] Analytics: source, signup, pay
- [ ] Test error reached my phone
- [ ] Privacy policy and terms up
- [ ] SPF, DKIM, DMARC pass
- [ ] Signup email in a Gmail inbox, not spam
- [ ] The audit prompt, all goal lines proven
- [ ] `/security-review` on the launch branch
- [ ] Stranger test on my phone, paid and refunded
- [ ] A friend did it while I watched

## One tiny experiment, today

Paste your link into a DM to yourself. If the preview is blank or says "Create Next App", that's your first fix, and it's a ten-minute one.
