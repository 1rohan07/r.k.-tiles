# R.K. Tiles: Operations App

A phone app (runs in the browser and installs to the home screen) for parchis, godown stock, the counters' weekly collection and shop sales. The labels are in English and Hindi.

## What it does

| Paper today | In the app |
|---|---|
| Parchi from the counter's delivery boy, and the duplicate you write | **＋ Parchi**: pick the counter, type the tile code and boxes. The rate fills in from that counter's rate list |
| Torn copy given to the godown worker | **Godown** tab: the worker taps **✓ Dispatched** and the stock goes down automatically |
| Matching the duplicates at the end of the day | **Day Check**: tick each parchi against the paper |
| Weekly bundle of duplicates for each counter | **Counters → counter → Make weekly statement**: share it on WhatsApp or print it, including the previous balance |
| Cash collected | **Payment received**: the balance updates on every phone |
| Godown stock register | **More → Stock List**: boxes in the godown and sample boxes at counters, with full history per tile |
| Samples at counters | **More → Give / return samples** |
| Own shop sales and tiles from nearby wholesalers | **Shop Sale**: each line is *our stock* or *from supplier X*. Supplier lines add to what you owe that supplier |

## Try it first (demo mode)
Right now the app runs in **demo mode**, where data is saved only in that one browser. To try it on this PC, open
the folder in VS Code with the "Live Server" extension, or upload it as in step 3 below. Then go to **More → Load sample data**.

---

## Setup so all 3 phones share the same data (about 20 minutes, free)

### 1. Create the database (Supabase)
1. Go to https://supabase.com, sign up, and click **New project**. Pick region **Mumbai** and save the database password somewhere safe.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, and click **Run**.
3. Go to **Authentication → Sign In / Providers**: keep **Email** on and turn **off** "Allow new users to sign up", so strangers can't join.
4. Go to **Authentication → Users → Add user → Create new user** and create **one** login for the owner/manager
   (e.g. `owner@rktiles.in`), with a strong password. Tick **Auto confirm**.
   Use this same login on every phone that needs the app. Each phone stays logged in, so you type it only once per phone.
   (If you ever want separate logins, e.g. to see who entered what, just add more users here. Nothing else changes.)

### 2. Connect the app
In Supabase go to **Project Settings → API** and copy the **Project URL** and the **anon public** key into `js/config.js`:
```js
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJhbGciOi...',
```
(The anon key is meant to be public. Your data is protected by the login.)

### 3. Put it online (Netlify)
1. Go to https://app.netlify.com/drop.
2. Drag the whole `rk-app` folder onto the page. You get a link like `https://something.netlify.app`.
3. (Optional) Make a free account to keep the site, and rename it under **Site settings** (e.g. `rk-tiles.netlify.app`).

To update the app later, drag the folder onto the site's **Deploys** page again.

### 4. On each phone
Open the link in Chrome, log in with the owner login, then tap **⋮ → Add to Home screen**. It now opens like an app.

---

## First-day checklist
1. **More → Tiles & default rates → Add many tiles at once**: paste one line per tile, `code, size, name, rate`.
2. **Counters → ＋ Add**: add each retail counter (name, WhatsApp number, area).
3. Open each counter → **Rates**: fill in only the tiles where that counter's rate is different from the default.
4. **Factory Inward**: enter your current godown stock as the opening stock (one time).
5. **Give / return samples**: record which sample boxes are at which counter.
6. **More → Suppliers**: add the nearby wholesalers you buy from for the shop.

## Import the day's parchis (notes, photo or Excel)
**Home → Import from notes / photo / Excel.** Write the counter name as a heading, with its tiles under it:
```
Sharma Tiles #211
GV601 10
FL-401 - 6 box

Gupta 06/12
MT1201 8
```
- **Typed notes:** best is to **copy the text and paste it**, which is always exact. A screenshot also works.
- **Photo of a handwritten parchi:** it reads it roughly (free, on the phone). Check every line on the review screen.
- **Excel / CSV:** columns named like `Date, Counter, Parchi No, Tile Code, Boxes` (any order) are picked up automatically.
- Nothing is saved until you check the review screen and tap **Save all**. Rows the app was unsure about are yellow,
  and lines it could not understand are listed in red.
- Photo reading needs internet the first time it's used on a phone (it downloads about 5 MB).

## Troubleshooting
**"permission denied for table …"**: the logged-in user has no table permissions. In Supabase, go to **SQL Editor → New query**, run the lines below, then refresh the app:
```sql
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
```
(These lines are already included in `schema.sql`, so a new setup won't hit this.)

## Good to know
- **Dispatch is what moves stock.** A parchi that is entered but not dispatched does not reduce stock yet.
- A parchi can be **edited or deleted only before dispatch**. After dispatch, use **Undo dispatch** first.
- **Undo statement** sends its parchis back to "unbilled" if a statement was made by mistake.
- **Stock correction**: after a physical count, enter the real number. The difference is recorded with your reason.
- Backups: Supabase keeps daily backups. You can also download any table as CSV from **Table Editor**.

## Files
```
index.html            page shell
css/app.css           styles
js/config.js          ← your Supabase keys go here
js/db.js              data layer (Supabase or demo)
js/calc.js            stock and balance calculations
js/pages/*.js         screens
supabase/schema.sql   database tables (run once)
sw.js, manifest.webmanifest, icons/   "Add to Home screen" support
```
