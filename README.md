# Treasure Scan

Point your phone at a flea market table. It stops on the card that sold for $5,000 and has a $30 sticker on it.

![The scanner holding a 2000 Bowman Tom Brady card, with past sales next to it](images/scanner.jpg)

**[Open the scanner](https://hoodiefade.github.io/treasure-scan/)** · [Attach price sites](#attach-price-sites-here) · [Give it to your AI](docs/PROMPT.md)

## Attach price sites here

Open [`docs/price-sites.js`](docs/price-sites.js). The slots are empty. Paste links to sites with prices of collectibles, sold lots, auction results or price guides.

```js
window.PRICE_SITES = [
  "", // paste a link to a site with collectible prices here
  "", // paste a link to a site with collectible prices here
  "", // paste a link to a site with collectible prices here
];
```

You can do the same on the page without touching the code, the links stay in your browser.

![Five empty slots for price sites](images/price-sites.jpg)

GPT-6.3 Astra then searches only these sites. A price shows up only together with a link to a page on one of them. Some shops close their pages to search, and then the price stays empty.

## What works right now

| | Needs | What you get |
| --- | --- | --- |
| Spotting an item it knows | nothing, runs on your phone | outline on the card, past sales, how much the sticker is below them |
| Teaching it your own item | one photo of the front | it spots that item on the next table |
| Asking Astra about everything else | your OpenAI key and your price sites | names, sold prices, the shop for each price |

Out of the box it knows one card, the 2000 Bowman Tom Brady from the clip. The rest is yours to add.

It cannot tell a real card from a good fake. Check the thing in your hands before you pay.

## How it spots a card

1. It takes up to 900 corners from the frame and describes the patch around each one with 256 bits.
2. It compares them with the saved points of every item it knows. The photo of the item is not stored in the code, only its points.
3. The matching points have to line up as one flat rectangle seen at an angle. Fewer than 18 of them and it stays silent.
4. A second pass moves the outline onto the corners of the card.

All of it is [one file](docs/engine.js) without libraries. Count it yourself on the clip from the page, you need [Deno](https://deno.com) and ffmpeg.

```sh
deno run -A tools/check.ts
```

On that clip it finds the card in 57 of 57 frames, even while another card covers half of it, and stays silent on all 33 frames before that.

## Where your picture and your key go

The camera picture stays on the phone. When you press "Ask Astra", one frame and your key go from the browser straight to `api.openai.com`. The page is not allowed to connect anywhere else, see the first lines of [`docs/index.html`](docs/index.html). The key is never saved.

## Your own copy

Fork the repo, fill in `docs/price-sites.js`, turn on GitHub Pages from the `docs` folder on `main` and open the link on your phone. Or paste [the prompt](docs/PROMPT.md) into Codex, Claude Code, Cursor or any agent with a browser and it does that with you.

To add an item to the code, make its fingerprint and put it into `docs/known-items.js`.

```sh
deno run -A tools/make-items.ts photo.jpg
```

## Credits

- Flea market clip from [Picking and Punching Cards](https://www.youtube.com/watch?v=Fe0EFUlfN4U)
- Past sales from [Sports Card Investor](https://www.sportscardinvestor.com/cards/tom-brady-football/2000-bowman-roy-promotion), [Mile High Card Co.](https://milehighcardco.com/2000_Bowman_Tom_Brady_ROY_Promotion_PSA_6_EX_MT-LOT101343.aspx) and [Fanatics Collect](https://www.fanaticscollect.com/premier/eb26d0d6-9df0-11ed-ba05-0a58a9feac02)
- Font [Geist](https://github.com/vercel/geist-font), OFL

Made by [@HoodieFade_](https://x.com/HoodieFade_). The code is MIT, the clip belongs to its author.
