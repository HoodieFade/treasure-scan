# Treasure Scan

Point your phone at a table on a card show or a flea market. It spots the thing you hunt for and shows what it really sold for.

![The scanner holding a 2000 Bowman Tom Brady card, with past sales next to it](images/scanner.jpg)

**[Open the scanner](https://hoodiefade.github.io/treasure-scan/)** · [First scan](#your-first-scan-step-by-step) · [Price sites](#attach-price-sites) · [Make it yours](#tune-it-for-your-device) · [Prompt for your AI](docs/PROMPT.md)

> **This is a skeleton, not a finished app.** The scanning works. The shops are not connected, the only item it knows is one card, and nothing is tuned for your phone. You plug in the prices you trust, teach it your things and adjust it to your device. Everything you need for that is below.

## What is ready and what you add

| Part | State | What you do |
| --- | --- | --- |
| Spotting a known item through the camera, a photo or a video | works, no key needed | nothing |
| Items it knows | one, the 2000 Bowman Tom Brady | [teach it yours](#teach-it-your-items) |
| Naming things it does not know, with GPT-6.3 Astra | the request is written from the OpenAI docs and tested on a sample answer, not with a live key | [add your OpenAI key](#your-first-scan-step-by-step) and check the first results yourself |
| Sold prices from shops | empty slots | [attach price sites](#attach-price-sites) |
| Prices straight from a shop's API | not built | [connect it](#connect-a-shop-directly) |
| Live camera from smart glasses | not built | [see glasses](#phone-computer-glasses) |
| Telling a real card from a fake | it can't | check the thing in your hands before you pay |

## Your first scan, step by step

**Without a key, one minute**

1. Open [the scanner](https://hoodiefade.github.io/treasure-scan/) on your phone.
2. The clip on the page is scanned live. Wait until it stops on the Brady card.
3. Go to "Teach it what you hunt for", take a straight photo of something flat you own, drag the frame onto its edges, write a name and press "Teach it this item".
4. Press "Turn on the camera" and point it at that thing on a table. It draws an outline when it finds it.

**With Astra, for things it was never taught**

1. Create a key at [platform.openai.com/api-keys](https://platform.openai.com/api-keys). The API is paid separately from a ChatGPT subscription, so add a little credit and set a spending limit there.
2. Make a separate key only for this, so you can delete it any time.
3. Paste one or more price sites into the empty slots on the page.
4. Paste the key into its field.
5. Point the camera at the table and press "Ask Astra about this frame". One frame is sent.
6. You get names, sticker prices it can read, and a sold price with a link if your sites have one. The page shows what the tokens cost. OpenAI bills web search on top of that.
7. Open the link and compare the year, the variant and the condition. A grade 10 price is not the price of the raw card in front of you.

## Attach price sites

A slot takes a plain link to a site, for example `https://www.example.com`. Astra then searches only the sites on your list, and a price appears only with a link to a page on one of them.

**On the page.** Paste the links into the slots. They stay in your browser, on that device only.

**In your copy.** Put them into [`docs/price-sites.js`](docs/price-sites.js) and everybody who opens your copy gets them.

```js
window.PRICE_SITES = [
  "", // paste a link to a site with collectible prices here
  "", // paste a link to a site with collectible prices here
  "", // paste a link to a site with collectible prices here
];
```

![Five empty slots for price sites](images/price-sites.jpg)

### Where to look for prices

These are starting points, not tested connections. Whether Astra can read a site depends on the site, so try each one with a thing whose price you already know.

| You hunt | Sites to try |
| --- | --- |
| Sports cards | [Sports Card Investor](https://www.sportscardinvestor.com), [SportsCardsPro](https://www.sportscardspro.com), [130point](https://130point.com) |
| Pokemon and other card games | [PriceCharting](https://www.pricecharting.com), [TCGplayer](https://www.tcgplayer.com) |
| Coins | [PCGS auction prices](https://www.pcgs.com/auctionprices), [Heritage Auctions](https://www.ha.com) |
| Vinyl | [Discogs](https://www.discogs.com) |
| Video games | [PriceCharting](https://www.pricecharting.com) |
| Comics, watches, art, antiques | [Heritage Auctions](https://www.ha.com) |

**eBay** limits automated search on many of its pages, so do not count on a plain eBay link. A site that collects eBay sales works better.

### How to pick a good one

- It shows prices things **sold** for. An asking price is only a wish.
- Each sale has its own page with a date.
- You can see the sale without logging in.
- Its terms allow automated search.

## Connect a shop directly

A link is the easy way. An API is the exact way, the shop answers with data and nothing is guessed. It is not built in, you or your AI agent add it.

| API | What it gives | What it takes |
| --- | --- | --- |
| [PriceCharting](https://www.pricecharting.com/api-documentation) | current prices | paid subscription, token |
| [PCGS](https://www.pcgs.com/publicapi/documentation) | coin data and auction prices | PCGS login, 1,000 calls a day |
| [PSA](https://www.psacard.com/publicapi) | checks a graded card by its cert number, no prices | PSA login, 100 calls a day for free |
| [Discogs](https://www.discogs.com/developers) | price suggestions for records | Discogs account with seller settings filled in |
| [eBay Marketplace Insights](https://developer.ebay.com/api-docs/buy/marketplace-insights/overview.html) | items sold in the last 90 days | closed, eBay has to approve you |

**The simple way, no server.** Write a small script that runs on your computer, asks the API about the items you hunt and writes the prices into `docs/known-items.js`. Run it before you go to a show. The scanner then works at the table without a key.

**The live way.** Put a small server between the page and the shop. The page sends a name, the server adds your secret token and returns the price.

- Never put a shop token into `docs/`. Everything in that folder is public.
- The page is locked to `api.openai.com`. Add the address of your server to `connect-src` in the first lines of [`docs/index.html`](docs/index.html).
- The place to call it from is `scan` in [`docs/astra.js`](docs/astra.js). It returns a list where every find has `name`, `sold_price`, `sold_when`, `sold_url` and `shop`. Fill those and the page draws the rest.

## Teach it your items

**On the page.** One photo of the front, a name, the last sold price and a link to that sale. It stays in your browser. Good photos are straight, sharp and without glare. Things with letters and pictures work, a plain coin or a ring does not have enough detail.

**In your copy.** You need [Deno](https://deno.com) and [ffmpeg](https://ffmpeg.org).

```sh
deno run -A tools/make-items.ts photo.jpg
```

Crop the photo to the edges of the item first. The command prints its fingerprint. Add an entry to `docs/known-items.js`.

```js
{
  id: "my-card-1",                 // any unique name
  name: "Full name of the card",
  short: "Short name for the label",
  check: "What to check before paying.",
  value: 120,                      // the price shown in big numbers
  sold: [
    { shop: "Shop name", what: "ungraded", when: "Nov 2026", usd: 120, url: "https://link-to-the-sale" },
  ],
  prints: [ /* paste the fingerprint here */ ],
},
```

One item can have several fingerprints, from different photos. Prices do not update by themselves, change them before a show.

## Make your own copy

1. Fork this repo.
2. Fill in `docs/price-sites.js` and `docs/known-items.js`.
3. Open Settings, then Pages, choose the branch `main` and the folder `/docs`, press Save.
4. In a minute or two your scanner is at `https://YOUR-NAME.github.io/treasure-scan/`. Open it on your phone and add it to the home screen.

To try changes on your computer first

```sh
deno run --allow-net --allow-read --allow-sys jsr:@std/http/file-server --host 127.0.0.1 -p 4190 docs
```

and open `http://localhost:4190`. The camera works only on `https` or `localhost`.

**Or let your AI do it.** Paste [the prompt](docs/PROMPT.md) into Codex, Claude Code, Cursor or any agent with a browser. It asks what you hunt for, finds price sites, shows you proof and builds the copy with you.

## Tune it for your device

| You see | Change | Where |
| --- | --- | --- |
| Slow, the phone gets hot | lower `392000`, the number of pixels it looks at | `docs/app.js` |
| Still slow | lower `MAXKP = 900`, the points per frame | `docs/engine.js` |
| Misses small cards far away | raise `392000`, or hold the phone closer | `docs/app.js` |
| Finds things that are not there | raise `need = 18`, the points that have to match | `docs/engine.js` |
| Misses a card behind thick plastic | lower `need = 18` a little, or teach it a second photo | `docs/engine.js` |
| The wrong camera opens | change `facingMode` | `docs/app.js` |
| Astra misses details | change `effort: "low"` to `"medium"`, slower and more expensive | `docs/astra.js` |
| You want other questions answered | edit the text in `prompt` | `docs/astra.js` |

Every item you add makes one look a bit longer. For a big collection, load only what you hunt that day.

### Phone, computer, glasses

- **Phone.** Tested in a phone-sized browser with a test camera. Try yours at home before you go.
- **Computer.** Drop a photo or a video of the table onto the scanner.
- **Smart glasses.** Record the walk, move the video to your phone and open it with "Photo or video". A live picture needs the developer kit of your glasses, and that part is yours to write.

## What you can add next

- A sound or a vibration on a find, so you don't stare at the screen
- A price limit, so it stays quiet about cheap things
- The cost of grading and shipping, taken off the price
- A list of finds saved after the walk
- A cert number check for graded cards through PSA
- Automatic price updates for the items it knows

## How it spots a card

1. It takes up to 900 corners from the frame and describes the patch around each one with 256 bits.
2. It compares them with the saved points of every item it knows. The photo of the item is not in the code, only its points.
3. The matching points have to line up as one flat rectangle seen at an angle. Fewer than 18 of them and it stays silent.
4. A second pass moves the outline onto the corners of the card.

All of it is [one file](docs/engine.js) without libraries. Count it yourself on the clip from the page.

```sh
deno run -A tools/check.ts
```

On that clip it finds the card in 57 of 57 frames, even while another card covers half of it, and stays silent on all 33 frames before that. It is one clip and one card, so test it on yours.

| File | What is inside |
| --- | --- |
| `docs/price-sites.js` | the empty slots for shops |
| `docs/known-items.js` | items and their past sales |
| `docs/engine.js` | finding an item in a frame |
| `docs/astra.js` | the question to Astra and the price check |
| `docs/app.js` | camera, drawing, the page |

## Where your picture and your key go

The camera picture stays on the phone. When you press "Ask Astra", one frame and your key go from the browser straight to `api.openai.com`. The page is not allowed to connect anywhere else, see the first lines of [`docs/index.html`](docs/index.html). The key is never saved.

## If something does not work

| Problem | Fix |
| --- | --- |
| The camera is blocked | allow it for this site in the browser settings, open the page by `https` |
| "OpenAI did not accept this key" | copy the key again, check that it was not deleted |
| "The limit is reached" | add credit or wait a minute |
| Astra names things but gives no prices | your sites have no such sale or are closed to search, try another site |
| "Too few details in this photo" | take it closer, straight, without glare |

## Credits

- Flea market clip from [Picking and Punching Cards](https://www.youtube.com/watch?v=Fe0EFUlfN4U)
- Past sales from [Sports Card Investor](https://www.sportscardinvestor.com/cards/tom-brady-football/2000-bowman-roy-promotion), [Mile High Card Co.](https://milehighcardco.com/2000_Bowman_Tom_Brady_ROY_Promotion_PSA_6_EX_MT-LOT101343.aspx) and [Fanatics Collect](https://www.fanaticscollect.com/premier/eb26d0d6-9df0-11ed-ba05-0a58a9feac02)
- Font [Geist](https://github.com/vercel/geist-font), OFL

Made by [@HoodieFade_](https://x.com/HoodieFade_). The code is MIT, the clip belongs to its author.
