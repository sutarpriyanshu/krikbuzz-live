# Krikbuzz Live

A real-time cricket match centre: live scores, over predictions, fan chat and AI that answers from match data.

Built so far: signup, login and roles, an always-live demo match with a scorecard computed from every ball, a WebSocket feed that replays missed balls, the match screen, over predictions with a leaderboard, a fan chat moderated by AI, AI commentary, innings recaps, "Ask the match" by text or voice, wicket alerts, a scorecard that opens offline, a live win chance, "What if?", which gives any ball another result, and the Super League, a simulated league with several matches at once.

## Run it

You need Node 22 and Docker.

```sh
npm install
docker compose up -d
cp .env.example .env   # then set JWT_SECRET
npm run build -w web
npm run dev            # http://localhost:3000
```

For web work, also run `npm run dev:web`. It reloads on change and forwards API calls to port 3000.

## Test it

```sh
docker compose exec postgres createdb -U krikbuzz krikbuzz_test
TEST_DATABASE_URL=postgres://krikbuzz:krikbuzz@localhost:5432/krikbuzz_test \
  TEST_REDIS_URL=redis://localhost:6379 npm test
```

The contract tests also run against a live link:

```sh
CONTRACT_URL=https://your-app.example npm run test:contract
```

To check that 50 fans each get every ball within a second, and that a dropped fan catches up:

```sh
npm run check:realtime -- https://your-app.example 50
```

For the contract tests, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` as well to include the admin check. Each live run creates a few test accounts.

## Deploy on Railway

One service runs everything, built from the `Dockerfile`. Railway may offer separate `server` and `web` services when it imports the repo: keep `server` and delete `web`.

| Setting on the `server` service | Value |
| --- | --- |
| Root directory | Empty |
| Custom start command | `node server/dist/index.js` |
| Watch paths | None |
| Healthcheck path | `/api/health` |

Add a Postgres database, then set the variables from `.env.example`. `DATABASE_URL` is a reference to the Postgres service.

These live in the dashboard because Railway retires `railway.json` on 1 January 2027.

## API

| Request | Access | Result |
| --- | --- | --- |
| `GET /api/health` | Anyone | `{ "status": "ok" }` |
| `POST /api/auth/signup` | Anyone | 201 with `token` and `user`; 409 if the email is taken |
| `POST /api/auth/login` | Anyone | `token` and `user`; 401 if the details are wrong |
| `GET /api/auth/me` | Logged in | `user` |
| `GET /api/matches` | Anyone | `matches` that are on, each with its score. The demo match is first, then the league matches |
| `GET /api/super-league` | Anyone | The simulated league: `season`, `standings`, `live`, `upcoming`, `results`, `leaders` and earlier `champions` |
| `GET /api/matches/:id` | Anyone | `match` with the full scorecard |
| `GET /api/matches/:id/balls?since=<seq>` | Anyone | `balls` after `seq`, in order, and `firstSeq` |
| `POST /api/matches/:id/simulate` | Admin | Bowls one ball now. Optional `{ "event": "six" }`: `dot`, `single`, `four`, `six`, `wicket`, `wide` or `noBall` |
| `POST /api/matches/:id/predictions` | Logged in | Body `{ "innings": 1, "over": 7, "bucket": "6-10" }`. 201 with `prediction`; 409 `prediction_locked` or `already_predicted` |
| `GET /api/matches/:id/predictions` | Logged in | Your `predictions` for the current loop |
| `GET /api/matches/:id/leaderboard?scope=<match or all>` | Anyone | `leaderboard`, the top 100, plus you if you are logged in and further down. `match` counts the current loop, `all` (the default) counts every loop |
| `POST /api/matches/:id/chat` | Logged in | Body `{ "text": "..." }`, up to 300 characters. 201 with `message`; 422 `message_blocked`; 429 `too_many_messages` |
| `GET /api/matches/:id/chat?before=<id>` | Anyone | The latest 50 `messages`, or the 50 before an id, oldest first |
| `POST /api/matches/:id/ask` | Anyone, 20 a minute | Body `{ "question": "..." }`. `answer`, `answered` (false for a refusal), `basedOn` (the stored facts used) and `asOf` (the score at that moment) |
| `POST /api/matches/:id/what-if` | Anyone, 20 a minute | Body `{ "seq": 812, "event": "six" }`: `dot`, `single`, `four`, `six` or `wicket`. `actual` and `instead`, each with the `score` and win `chance` after the ball, and an `explanation` |
| `GET /api/leagues` | Anyone | `leagues` (also tournaments, formats and domestic competitions) and the current `series`, each with the matches that are on now, the next match and who streams it |
| `GET /api/leagues/:id?season=&team=&format=` | Anyone | The schedule, results, teams and top players of a season, by default the latest. `season=all` covers all of them |
| `GET /api/leagues/series?series=<name>` | Anyone | The same for an international series |
| `GET /api/series?team=&year=&women=1` | Anyone | International `series`, by default the latest ones of the main men's teams |
| `GET /api/league-matches/:id` | Anyone | `match` with its full scorecard |
| `GET /api/rankings` | Anyone | The first five of all 20 ICC `boards`, and the date they are from |
| `GET /api/teams` | Anyone | `groups` of national and league teams, men and women |
| `GET /api/teams/:name?women=1&contest=&year=` | Anyone | `team` with its record by format or league and against each opponent, finals won, best performances, top players and matches |
| `GET /api/players/:id` | Anyone | `player` with figures for each format, tournament and league, and the latest matches |
| `GET /api/search?q=<text>` | Anyone | `players`, `teams`, `series`, `leagues` and `matches`, such as "virat kohli", "csk" or "stars v heat" |
| `GET /api/matches/:id/summary` | Anyone | `summary` of the innings that ended last, with 3 `highlights`, or null |
| `GET /api/admin/test-accounts` | Admin | `count` of the accounts that live contract runs left behind |
| `POST /api/admin/test-accounts/delete` | Admin | Deletes those accounts, with their predictions and messages. `deleted` is how many |
| `GET /api/alerts/key` | Anyone | `publicKey`, which a browser needs to subscribe to wicket alerts |
| `POST /api/matches/:id/alerts` | Anyone, 20 a minute | Body is the browser's push subscription: `endpoint` and `keys`. 201 with `until`, an hour from now |
| `POST /api/matches/:id/alerts/off` | Anyone, 20 a minute | Body `{ "endpoint": "..." }`. Stops the alerts |
| `GET /api/news` | Anyone | `items`, the latest cricket headlines with `title`, `source`, `url` and `at`, and `updatedAt` |
| `GET /api/status` | Anyone | This server's `instance`, `realtime` mode, `viewers`, `time` on the clock that stamps balls, how long the last 100 balls took to store (`storeMs`), how many network packets were sent again (`packetResends`), and how the AI models and wicket alerts are doing |
| `WS /ws?matchId=<id>&since=<seq>` | Anyone | See below |

Errors look like `{ "error": { "code": "...", "message": "..." } }`.

## How the match works

- **Balls are the only record of play.** `server/src/cricket/scoring.ts` computes every score, batting line and bowling line from them. The tests compare it with a separate recount over 300 simulated matches.
- **The demo match never stops.** A ball is bowled every 2.5 seconds (`BALL_INTERVAL_MS`). When a match ends, the next ball starts a new one, called a loop.
- **`seq` never resets.** The match row is locked while a ball is stored, so two servers can't use the same number.
- **Balls don't wait for the disk.** They are committed to Postgres before any fan sees them, but with `synchronous_commit` off, because disk stalls on the free host delayed some by over half a second. If Postgres itself crashes, the last ball may be lost and bowled again.
- **One server bowls at a time.** It holds a Postgres advisory lock. If it stops, another server takes over within a couple of seconds and carries on from the last stored ball.
- **Replay goes back to the start of the previous loop.** A client with an older `since` can tell from `firstSeq`, because it is more than `since + 1`.
- **Overs are numbered from 0**, so `over: 4, ball: 3` is shown as 4.3. A wide or no-ball shares its number with the ball bowled again.
- **Balls are kept for 3 days.** Final scorecards are kept for good.

The teams are invented, and their players are well-known Indian cricketers, past and present (`server/src/cricket/teams.ts`). Everything they do comes from the simulator, not from their real records, and the pages say so. A new squad takes effect from the next match, because each match keeps the squads it started with. Where several players share a surname, such as Sharma or Singh, the first name is used on its own.

## How live scores of real matches work

With `HIGHLIGHTLY_API_KEY` set, the server gets scores of matches around the world from [Highlightly](https://highlightly.net). Its free plan allows 100 requests a day, so `server/src/realCricket/plan.ts` plans them:

- A timer on the server makes every request. Fans only read the stored copy, so opening a page never uses one, and two servers share one count in Postgres.
- One request reads the scores of up to 100 matches of a day. During play it is repeated every 5 to 45 minutes, so that the requests last until the final match ends, and about every 3 hours when nothing is on.
- With each update, the scorecards of the big matches (India and the big leagues) are fetched too, and saved together with the scores. If no big match is on, one smaller match is followed when there are enough requests. A scorecard that is older than its score is never shown.
- Every other match gets its scorecard once, after it ends. Up to 25 requests are held back for these, 5 are for points tables, and 5 are spare.
- If the service fails or the limit is reached, fans keep the last scores, with their time.

Highlightly lists many small matches without a score. With `CRICKETDATA_API_KEY` set, `server/src/realCricket/small.ts` looks those up at [CricketData](https://cricketdata.org), which has another 100 free requests a day. It asks only while such a match is on, every 5 to 45 minutes, and gets up to four final scorecards a day, because each of them counts as ten requests.

There is no ball by ball for these matches, because the source has none. Without the key, the pages show only the schedule. `/api/status` shows the day's count and the last error.

## How the cricket news works

The News page shows headlines from about 50 papers, agencies and cricket sites. They come from the article lists of [The GDELT Project](https://www.gdeltproject.org), which follows news around the world, needs no key, and lets anyone show its data with a credit and a link.

- GDELT publishes the lists as files every 15 minutes. Its search service would be simpler, but it often refuses requests from a free host, which shares its address with other apps.
- A timer on the server reads each new file once, for all servers, about 20 minutes after its time. It reads line by line, so the live balls don't wait. After a pause it catches up with the last day. `/api/status` shows the last error under `news`.
- Only the headline, its paper and its time are kept, for three days. There are no copied articles or pictures: each headline opens at its paper.
- `server/src/news/read.ts` lists the papers and decides what is cricket news. It leaves out betting tips, fantasy teams, and copies of the same headline.

## How the Super League works

Eight invented teams play an endless league beside the demo match. The code is in `server/src/superLeague`.

- **Each season is drawn at random.** Everyone plays everyone once, the top four play semi-finals, and the winners a final. No team ever has two matches at once. A season takes about three and a half hours, and the next one starts a few minutes after the final.
- **Up to three league matches are on at once.** Each has its own scoreboard, predictions, leaderboard, chat, alerts and "Ask the match", because all of it already works by match id.
- **The demo match comes first.** The same server bowls both, but in separate loops, so a problem in the league can't stop the demo. League balls come every 3.5 seconds, and the matches take turns to write to Postgres.
- **The table is worked out from the results,** never stored. Two points for a win, one for a tie, then net run rate, where a side that is all out counts as having faced 20 overs. A tied knockout match goes to the side that finished higher.
- **A match ends once.** After its last ball it takes no more balls or predictions, but the scorecard can still be opened.
- **A late start moves the schedule.** If the server was away, the remaining matches keep their gaps and get new times.
- **It uses no AI limit for commentary.** League balls take lines that the AI wrote for earlier balls of the same kind, or the plain description, and recaps are plain facts. Questions and chat checks still use the AI.
- **Old seasons are cleared.** Results are kept for good. Scorecards, balls, chats and predictions of league matches go after two seasons, because the free disk is small.

## How the live feed works

A client connects to `/ws?matchId=demo&since=<last seq it saw>` and receives JSON messages:

1. One `"type": "ball"` message for each ball after `since`, in order.
2. One `"type": "synced"` message with `firstSeq`, `lastSeq` and `replayed`, the number of balls just sent.
3. Every new ball as it is bowled.

Without `since`, a client gets live balls only.

A `"type": "leaderboard"` message with the current loop's top 100 follows the last ball of every over. Chat messages arrive as `"type": "chat"`. Neither is replayed after a drop, so read them again over HTTP. `"type": "commentary"` carries `lines`, each with the `seq` of its ball, and `"type": "summary"` carries an innings recap.

- **Replay can't race with live balls.** Each server keeps the current and previous loop in memory. It sends the missed balls and adds the client to the live feed in one step, so no ball can fall between the two.
- **Lost messages are recovered.** A gap in `seq`, or 4 seconds of silence, makes the hub read the missing balls from Postgres.
- **Servers are linked by Redis.** The server that bowls sends each ball to its own fans directly and to the others through Redis. If Redis is down, other servers fall back to reading Postgres.
- **Slow or vanished clients are dropped.** They reconnect with their last `seq` and lose nothing.

## How predictions work

- **Fans pick 0-5, 6-10 or 11+ runs for an over.** The right range earns 10 points and a range next to it 3. Extras count as runs. `over` counts from 0, as it does on a ball.
- **An over locks at its first delivery, even a wide.** The app offers the next over, and the API accepts any over that hasn't started. A prediction and a ball both lock the match row, so neither can slip in while the other is being stored.
- **One prediction per fan per over** is a primary key in Postgres, so repeated or parallel requests can't add a second. Predictions can't be changed.
- **Points can't be awarded twice.** The last ball of an over is stored in the same transaction as the over's runs and what each range earned. The leaderboard adds up points from those rows, so there is no separate scoring job to fail or repeat.
- **An over cut short by the end of an innings still counts.** An over that is never bowled earns nothing.
- **Between matches**, predictions are for the match about to start. The app sends `loop` with each prediction, so one made for a finished match is refused.

## How the chat works

- **Every message is checked before anyone sees it.** `server/src/chat/rules.ts` blocks swearing and blatant abuse in English and romanised Hindi at once. Gemini then judges the rest, in any language or script. A blocked message gets a 422 and is not stored.
- **Fans can't talk the AI round.** Their messages are sent as JSON data, apart from the instructions, and the answer can only be allowed or not for each message id.
- **The chat never waits long for the AI.** If one model fails or takes over 0.9 seconds, the next one is asked too. After 2.5 seconds without an answer, the message goes through on the plain rules alone and is stored with `checked_by` set to `rules`.
- **Those messages get a second look.** The AI is asked again after 3, 30 and 120 seconds, and once more if the server restarts. A restart also removes the last day's messages that break the current plain rules. If it finds abuse, the message is deleted and a `"type": "chat_removed"` message takes it off every screen.
- **The free limit is stretched.** Messages that arrive during a request share the next one, repeated texts are asked about once, and each model has its own limit.
- **The rate limit is one Postgres update.** It locks the fan's row, so 5 messages in 10 seconds holds for parallel requests and across servers.

## How the AI is kept honest

- **The AI never works out a number.** `server/src/ask/facts.ts` turns stored balls into plain sentences, such as totals, strike rates and the biggest over. The tests compare them with a separate recount.
- **Ask the match** gives the AI those numbered facts and the question. The AI must name the facts it used, or say that they don't hold the answer.
- **The AI is told that the players' real lives don't count.** It knows the real cricketers, so every instruction says to use nothing from outside the match.
- **Every answer is checked before a fan sees it.** `server/src/ai/grounding.ts` looks for any number, player or team that isn't in the facts the AI named. If it finds one, the fan gets the facts themselves. Fans can open the facts behind every answer.
- **Limits of the check:** it covers numbers and names, not every word, so a wrong description could still slip through.
- **Commentary never holds up a ball.** A ball goes to fans first. The AI's line follows a few seconds later in its own message, and until then the feed shows what the simulator recorded: the length, the shot and where it went. The same check applies to each line, using only that ball's facts.
- **Recaps** are written when an innings ends. A highlight that fails the check is replaced with a plain fact, so there are always 3.
- **It fits the free limits.** Commentary for several balls shares one request. While nobody is watching, familiar balls take one of the AI's earlier lines instead. Commentary and recaps use Gemma, which has a much larger free limit, and that leaves Gemini for questions and chat.
- **Commentary survives an overloaded model.** A ball without a line is tried up to 4 times. It turns to Gemini for a capped number of requests, then to lines the AI wrote for earlier balls of exactly the same kind, with this ball's players. If there is none, the plain description stays.
- **Without AI,** common questions such as the top scorer are still answered from the same facts.

## How the match screen works

- **The browser and the server share the scoring code.** The screen loads the match once, then works out the score and scorecard from each ball with `server/src/cricket/scoring.ts`, so they can't disagree.
- **It recovers by itself.** After a drop, or 10 seconds of silence, it reconnects with its last `seq`, waits for the replay to finish, and says what the fan missed. Retries wait longer each time, with a random part so that fans don't all return at once.
- **A gap is never hidden.** If a ball is missing, the screen reloads the match instead of guessing.
- **Every feature is one tap away.** Six tabs right below the score (`web/src/components/sections.ts`) hold the balls, scorecard, stats, predictions, chat and Ask, all visible at 360 px. They and a one-line score stay at the top while the page scrolls. The 3D match centre has the same six.
- **It works from 360 px wide, and by keyboard.** It has a night and a light mode, switched at the top of every page and remembered on the device. Both are one set of colours in `web/src/index.css`, used by every page, and the 3D stadium has the same two (`web/src/centre/scene/palette.ts`). Screen readers hear every wicket and the score after each over.

## How the 3D match centre works

Every simulated match has a "Match centre" button that opens `#/centre/<match id>`: the match in a 3D stadium, with the scorecard, ball by ball, chat, predictions, charts and Ask beside it. On an Android phone it fills the screen and turns to landscape. The code is in `web/src/centre`.

- `scene/choreography.ts` turns a ball into movement: where it pitches, where it is hit, who fields it and when its outcome shows. The runs, wicket, length, shot and direction come from the match. The rest, such as the exact path or how far a six goes, is worked out from the ball's number, so every fan sees the same thing. It makes no difference to the match.
- **Every match is at a real ground.** `server/src/cricket/venues.ts` lists 16, ten in India and six abroad. Each Super League team has its own home ground, the final is at the Narendra Modi Stadium, and the demo match visits a ground abroad for each loop. The ground is stored with the match.
- **Each ground has its own 3D model**, described in `scene/grounds.ts`: its stands, roofs, floodlights, seats, walls and what lies around it, such as Table Mountain or the Howrah Bridge. `stands.ts`, `outside.ts` and `landmarks.ts` build it. They are likenesses, not surveys: the field has one size, and the surroundings stand closer than in life. `#/ground/<id>` shows one without a match. The pictures in `web/src/images/grounds` were taken from the models.
- **How it looks real.** `daylight.ts` has the sky with its clouds, the sun or the floodlights, and the lens (glow, darker corners). `surfaces.ts` has the materials, `builder.ts` the curved strips that rows of seats, roofs and walls are made of, and `figure.ts` the players: one skin over a skeleton. There are no models or photos to download: every shape and picture is made by code when the page opens.
- `scene/Stadium.ts` puts it together with three.js. The shadows of the stands are drawn once, because they never move. Phones get smaller shadows, fewer trees and fans, and two floodlights in place of three. A device that still can't keep up loses the glow, and then some of its pixels.
- The score beside the stadium waits until the ball has got there, about two seconds after the server sent it. After missed balls, in a hidden tab or during a replay, the page goes straight to the newest score (`reveal.ts`).
- **TV mode looks like a broadcast.** The picture changes by itself between four cameras (behind the bowler, side-on, behind the batter and high up), each of which turns with the ball. One slim bar holds the score, and the buttons stay away until a tap. Two commentators react only to boundaries, wickets, milestones and other special moments, and let the other balls pass (`web/src/centre/commentary.ts`). Their lines are recorded beforehand with Kokoro, a free open voice model, by `scripts/record-commentary.py`, so nothing runs or costs anything during a match. The lines name no player, because names joined into a sentence sound like a machine.
- The 3D code is a separate file of about 200 kB that only this page loads. Without 3D, everything beside the stadium still works. With reduced motion, the camera stays still.

## How "What if?" works

The win chance is worked out, not guessed by an AI. `server/src/cricket/forecast.ts` starts from the last ball of a match and goes backwards, weighing every result a ball can have with the same odds the simulator bowls with. That gives the exact chance for any score, apart from one shortcut for free hits. A test checks it against hundreds of matches played out one ball at a time.

Phones run the same code as the server, so changing a ball gives its numbers at once, even offline, and costs the server nothing. Only the explanation comes from the server. The AI gets the finished numbers as facts, and its words are replaced with a plain sentence if they hold any other number or player. Each answer is kept, so many fans asking about one wicket use the AI once. The fast models answer the first 150 a day, and the slower ones with the larger limit take over after that.

## How the leagues work

The "World Cricket" pages cover real cricket, apart from the live demo match: men's and women's internationals by series and by format, eight ICC and Asia Cup tournaments, 13 leagues and 11 domestic competitions. There are about 21,000 scorecards.

- **Results come from [Cricsheet](https://cricsheet.org),** which lists every ball of every match, for free and without a key. `server/src/leagues/scorecard.ts` counts the balls into a scorecard. The data is under the [ODC Attribution License](https://opendatacommons.org/licenses/by/1-0/), so every page names the source.
- **Fans never wait for Cricsheet.** Twice a day one server asks whether a league's file has changed, and stores only the matches that are new or corrected in Postgres. All pages read from there. If Cricsheet is down, everything stored still works.
- **Loading doesn't delay the live match.** Matches are read one at a time, and balls go out in between. The first load of all 21,000 matches took about 90 seconds in a test, and no request took longer than 52 ms meanwhile.
- **Live matches are not followed.** By the schedule, the server knows when a match is on, and its card opens the service that streams it in India. New scorecards arrive a day or two after a match.
- **Simulated and real cricket are kept apart.** The switch at the top of every page changes sides, and each side has its own menu: Live, Super League and Grounds for the simulation, and Scores, Series, Teams and Rankings for World Cricket. A dot on the switch tells that a real match is on. The app opens on the side the fan chose last (`web/src/app/world.ts`).
- **What is missing:** Cricsheet leaves out Afghanistan's men's matches and some older ones, so international figures can be lower than the official ones, and the pages say so. It has no scorecards of the Vijay Hazare or Ranji Trophy. The Vijay Hazare Trophy is here with its schedule only.
- **It fits a small free database.** Everything takes about 150 MB. The tables are "unlogged", so that loading them can't fill the disk with Postgres's log. After a database crash they are empty, and load again within an hour. Loading stops if the database grows past 280 MB. `storage` in `/api/status` shows what takes up the space.
- **Photos come from [Wikimedia Commons](https://commons.wikimedia.org),** where they are free to use with the author's name, which each player's page shows. Wikidata says which photo belongs to which ESPNcricinfo number, and Cricsheet lists those numbers. `server/src/leagues/photos.ts` looks every three days, slowly, as Wikimedia asks. Players without a free photo get a card with their initials.
- **Teams keep their history when they are renamed.** `server/src/leagues/teams.ts` lists the earlier names, so Delhi Capitals includes the Delhi Daredevils years. Wins and losses are read from the result, and a super over counts as a win.
- **ICC rankings are typed in** in `server/src/leagues/rankings.ts`, with their date, because nobody offers them as free data. The ICC changes them once a week.
- **Schedules are typed in** in `server/src/leagues/fixtures.ts`, because no free source offers them as data. A match leaves the schedule once its result is stored. Add new seasons there, and check for changed dates now and then.

## How the offline app works

- **The service worker stores the app itself.** `web/src/sw/sw.ts` is built to `/sw.js` with the list of files in that build. A new build has a new version, which replaces the old files once all the new ones are stored.
- **The scorecard is saved on the phone** every 10 seconds, when the app is hidden and when the connection drops. Opened without a connection, the app shows it with the time of its last ball. It then catches up like any other reconnect.
- **Live data is never answered from the service worker's cache,** so a fan can't mistake an old score for a live one.

## How wicket alerts work

- **They use Web Push,** so they arrive with the app closed. They work in Chrome, Edge, Firefox, and on iPhones once the app is on the Home Screen.
- **The first alert confirms that it works.** It is sent while the fan is subscribing, and a browser whose push service refuses it isn't stored.
- **Alerts last an hour,** because the demo match never ends. Each one replaces the last, and one that can't be delivered within a minute is dropped.
- **Nobody is alerted twice.** Only the server that bowled the ball sends them, after the ball has gone out to live fans.
- **The server only calls known push services.** Anyone can subscribe, so any other address is refused.
- **There are no keys to set up.** The first server to need the signing keys makes them and stores them in Postgres. Whoever can read the database could send alerts in the app's name.

## How voice works

The microphone button on the Ask tab uses the browser's own speech recognition, and the answer is read aloud. It is free, but the browser may send the audio to its maker, such as Google or Apple. The button is hidden in browsers without it, such as Firefox. The question then takes the same path as a typed one, with the same checks.

## Security choices

- Passwords are hashed with scrypt at OWASP's 16 MiB setting, which fits a 512 MB host.
- Signup always creates a fan. The admin account comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
- Roles are read from the database on every request, so a role change applies at once.
- Signup and login are limited to 100 requests a minute per IP address.
