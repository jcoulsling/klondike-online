# Pokémon Klondike Version online

A web page that runs the game in the browser, with a small server that lets people
in the same room see each other walk around on the overworld.

## What is in here

- `server.js`: serves the page and relays where each player is (a web socket at `/ws`), and the small
  sign-in and save API (`/api/...`). It holds no game or patch. The three servers A, B and C are in memory only.
- `accounts.js`, `storage.js`: names, passwords and saves (see below).
- `public/index.html`: the page. The player drops their own FireRed (US 1.0) and the
  `.bps` patch. The page makes the game in the browser (CRC checks first), starts
  the emulator and joins a room.
- `public/mgba.js`, `public/mgba.wasm`: the mGBA emulator built for the web
  (`@thenick775/mgba-wasm` 2.6.0, mGBA is MPL 2.0, https://mgba.io). Not changed.
- `render.yaml`: for Render.

## How other players get into the game

The ROM has a small block of memory (`gHanMailbox`, `src/han_multiplayer.c`) that
starts with the letters KLNDKMBX. Every frame on the overworld the game writes where
the player is (map, tile, facing, walking, picture) and draws up to four other
players as sprites from the same block. The page finds the block in the emulator's
memory, sends "mine" to the server about 20 times a second and writes what the
server sends into "others". The game itself has no link to the internet.

Walking, running and the bike show; nothing else is shared. No talking, trading or
battling yet. Trading and battling would need the link cable to be carried over the
net, which is a separate job.

## Reading help (Translate, saved words, review, Anki)

Under the game there is a Translate button (and one in the menu on a phone). It takes a
snapshot of the running game, finds the line the game is showing, looks it up in a word
list and shows the English next to it. The game is not changed and no patch is needed.

- **How the line is found.** The page asks the emulator for a save state (`saveStateSlot`),
  reads the game's memory from it, and looks for pointers to text. The text is turned back into
  letters with the game's own character table (`learn-data.js`, made from `charmap.txt` plus the
  Hän letters). It takes a snapshot a moment after each button press so the line that just
  changed can be told from old ones. Screens with several text blocks show them one at a time
  (the arrows in the panel).
- **The word list** is the `.json` from the translator page (`rows`, `rules`, and an optional
  `words` list of `{han, english}`). The player loads it themselves. It is read on their device,
  kept in the browser's local storage, and never sent anywhere. It is not in this repository.
- **Nothing is made up.** A line gets an English meaning only if it is in the word list. A word gets
  a meaning only if the word list has it or the player types it. Words without one show as dashed
  and ask the player what they mean.
- **Saved cards** (words and lines) are kept in local storage with a simple spaced review
  (Again, Hard, Good, Easy). **Anki file** makes an `.apkg` (`sql-wasm.*` is sql.js, MIT, built into the
  page's own files so nothing loads from elsewhere). **CSV** is the fallback, UTF-8 with a BOM.
  Cards say the translations are not final.
- **Files.** `public/learn.js` (all of it), `public/learn-data.js` (character table),
  `public/sql-wasm.js` and `public/sql-wasm.wasm`. `index.html` has the buttons, the panel's styles,
  and sets `window.__rom` to the game it started.

## Put it on Render

1. Put this folder in a GitHub repository (no game files: `public/` holds only the
   emulator and the page).
2. On render.com, New > Web Service, pick the repository. Render reads `render.yaml`
   (Node, `npm install`, `npm start`).
3. Open the address Render gives. Players use it with their own game file and the
   patch file you give them.

The free plan sleeps after a quiet while and the first visit then takes a minute.
Rooms are lost when it sleeps. The page needs `https`, which Render gives.

## Run it on your own computer

    npm install
    npm start
    # open http://localhost:3000

## The patch file

It is a difference between the original game and the hack, so it holds the new
pictures and the music. Give it only to people you mean to play with. Do not put it
in the repository or on the page.


## Names, passwords and saves

A player types a name and a password. A name nobody has used yet is taken by the first password typed for it (there is
no reset; to reset one, delete that player's file in the saves repository). Leaving the name empty plays as a guest
with no save.

- The browser makes 64 bytes from the password (PBKDF2, 200,000 rounds, a salt kept by the server). The first half is
  sent to log in and the server keeps only a scrypt hash of it. The second half becomes an AES-GCM key that never leaves
  the browser.
- The game's save file (`klondike.sav`) is compressed and encrypted in the browser before it is sent, a few seconds after
  the game writes it. At the next sign-in it is fetched, decrypted and put in the emulator before the game starts, so it
  is on the Continue screen. The server and the repository only ever hold the scrambled save.
- Wrong passwords: five in a row lock that name for ten minutes; an address may try 40 times in ten minutes.
- One JSON file per player, in a private GitHub repository (`SAVES_REPO`, default `jcoulsling/klondike-saves`), written with
  `SAVES_TOKEN` (a fine-grained token for that one repository, Contents read and write; set it in Render > Environment,
  never in code). A separate repository means saving does not redeploy the site. Without a token everything is kept in
  memory and lost on restart; the server logs that at start.
- `storage.js` is the only file that knows where records live (`get(key)`, `put(key, text, version)`). To move to R2, S3 or a
  database, write another class with those two methods and choose it in `open()`.
- The name Rowan, with no save yet, begins from `public/seed/rowan.sav`: Pallet Town, eight badges and a competitive team
  (see `src/han_rowan.c` in the decomp patch). Make it again after big changes to the game with the steps in the
  decomp README.

## When the game is updated

`public/patch.json` holds the date and the check number of the newest game (the target check number of the newest `.bps`).
After you make a new patch, put its date and `rom` value there (the last 8 bytes before the final 4 of the `.bps`, or the CRC32
of the patched game) and push. The page then tells players with an old kept copy, or an old patch file, that a new patch is needed.
