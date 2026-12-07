# xianliu-check

A small public site that checks whether an X account looks shadowbanned (限流). It is aimed at people who post on X in Chinese or English. You type a handle, and the page reports four visibility checks, an account score from 0 to 100, and a draft post you can share.

The owner is Ku ([@Ashen6tooatt](https://x.com/Ashen6tooatt)). The code is meant to be read out loud: each check is a plain function, and the page says when it does not know.

English is the default language. Simplified Chinese is the other language, chosen with the EN / 中文 toggle. The choice is stored in the URL (`?lang=zh` or `?lang=en`) and in a cookie named `xianliu_lang`, so a shared result link opens in the language that was on screen. The share draft follows that language: English posts use `#shadowban`, Chinese posts use `#限流`.

## Why Next.js

Ku's other app, [grok-backtester](https://grok-backtester.streamlit.app/), is a Python app on Streamlit. Streamlit is a good fit for a notebook-style tool. This one is a public page people open on a phone, share by URL, and switch between two languages. Next.js on Vercel does that with one free project: a result lives at `/r/handle?lang=zh`, the bearer token stays on the server, and the layout is ordinary HTML and CSS.

## How a check runs

1. The person submits `@handle` or a profile URL. `lib/parse-handle.ts` accepts `@name`, `name`, `x.com/name`, and `twitter.com/name/status/…`.
2. `lib/run-check.ts` looks at `X_BEARER_TOKEN`.
   - Empty: demo mode. `lib/demo.ts` builds a sample snapshot. No network call.
   - Set: `lib/x-client.ts` calls the official X API v2 at `https://api.x.com`.
3. Both paths produce the same snapshot shape. `lib/checks.ts` turns it into four statuses. `lib/score.ts` turns the profile and posts into the 0–100 score.
4. The result is cached in memory for 15 minutes (`CHECK_CACHE_TTL_SECONDS`), so a refresh does not call X again.
5. Share opens `https://x.com/intent/post` with the text filled in. The site never posts.

A status is only `pass` or `fail` when the snapshot contains the evidence that rule asks for. Otherwise it is `unknown`. Unknown is left out of the ban headline. It is not a quiet pass, and it is not a quiet fail.

Past checks are stored in the browser under `localStorage`, on that device only.

## The four checks

X does not publish a shadowban flag. These checks read public API output. They can be wrong, and two of them are approximations.

### Search suggestions — approximate

**Question.** When someone types the handle, does the account still show up in search suggestions?

**What we actually call.** `GET /2/users/search?query=handle` with the app bearer token, first 10 users.

**Pass.** The exact handle is in that page.
**Fail.** The account exists, and the page does not contain the handle.
**Unknown.** The endpoint rejects the token, the route is missing, or the call errors. User search is often limited to a logged-in user token, so a normal bearer token may land here. That is the honest result.

This is profile search, not the live dropdown under the search box. Confidence is marked approximate. The card includes the three taps to check the real dropdown from a second account.

### Search ban — direct, with a 7-day window

**Question.** Does `from:handle` still return recent posts?

**What we actually call.** The user's recent posts (`GET /2/users/:id/tweets`, reposts excluded) and recent search (`GET /2/tweets/search/recent?query=from:handle -is:retweet`). Recent search only covers 7 days.

**Pass.** Search returns at least one post. The account is in the public search index.
**Fail.** The timeline has an original post or reply that is at least 15 minutes old and at most 7 days old, and search returns an empty page.
**Unknown.** The account is protected, the only posts are reposts, every post is too new or too old for that window, or the API errors. A protected account is unknown here, not a ban.

Posts under 15 minutes are ignored because the index lags. Reposts are ignored because X search does not list them. A pass or a fail is a direct read of that index, which is not the same as every view inside the app.

### Ghost replies — weak evidence

**Question.** After a reply is posted, can other people still find it in the conversation?

**What we actually call.** Up to two recent replies from the timeline, then `conversation_id:<root> from:handle` in recent search. The second call is skipped once one reply is found, to save credits.

**Pass.** A reply id comes back in that conversation search.
**Fail.** The conversation search returns some other post from this account in the thread and does not return the reply.
**Unknown.** There is no recent reply, the reply is outside the 7-day window, the page is empty, search already failed for the whole account, or the API errors.

An empty page is not a ghost ban. The reply might simply be missing from the index. We also skip this check when search itself failed, because a search ban would hide the reply for a different reason. Confidence stays low: conversation search is not the thread you see in the app.

### Reply deboost — unknown on the live API

**Question.** Is the reply still in the thread, but pushed down or hidden behind “Show more replies”?

**What that would take.** The same reply present in Latest and missing from the default ranked view, after the thread is read to the end.

**What the official API returns.** Post ids. It does not return the default order, and it does not return the “show more” bucket.

**Result in v1.** Unknown, every live and demo check. The rule for the two lists is still in `judgeRankSamples`, and the tests lock it, so a later data source cannot be wired up by guessing from view counts. The card tells the reader how to compare Latest and the default order themselves.

## Account score

The score is separate from the four checks. Seven parts add up to 100. It describes the profile, recent posting, and reach.

Each part is rounded to a whole number. Age and Premium are light. Followers, reach, and engagement rise on a log scale, so a blue check, a few years of age, or an okay ratio cannot carry a small account into the 70s.

| Part | Max | Rule |
| --- | --- | --- |
| Profile | 10 | Display name different from the handle (2), bio of ~20 characters (4, or 2 if shorter), location (1), website (1), custom avatar (2). A default avatar counts as missing. |
| Followers | 24 | Log scale of follower count, leveling off near 1,000,000, then bent so the first few hundred followers stay low. Multiplied by a ratio factor that is full at 2 followers per follow, and the square root of (ratio ÷ 2) below that. A weak ratio still keeps 45% of the size credit. Zero following counts as a full ratio. Under 10 followers this part is capped at 3. Zero followers is 0. |
| Account age | 6 | Log scale from a new account to about 8 years. A missing or future date is 0. One year is not full marks. |
| Premium | 4 | 4 when `verified_type` is `blue`. Business and government badges are shown on the profile and do not take these points. |
| Posting regularity | 14 | Log scale of original posts and replies in the last 7 days. 0 is 0. 7 or more is 14. Reposts are left out. |
| Engagement | 21 | Log scale of (likes + replies + reposts + quotes) ÷ views, from 0.2% to 8%. Total views on that sample, from 40 to 100,000, gate it: the part keeps 20% of the rate score and puts the other 80% behind the view volume, so a handful of views cannot fill it. With no view counts, a weaker stand-in is 3 when posts average at least one response, otherwise 1 if there is any response, or 0. |
| Reach | 21 | 70% follows the log of typical (median) views, from 8 to 150,000. 30% follows the log of typical views ÷ followers, from 3% to 100%. A high percentage of a small audience stays low. |

Bands: 0–39 weak, 40–59 fair, 60–79 steady, 80–100 strong. Small or new accounts usually land around 20–45. A solid mid-size account lands around 50–70. 80 and above is uncommon and is meant for a large, healthy, very engaged account.

The page lists up to four tips, largest gap first. The tip text uses these weights, including the log ceilings. If the timeline could not be read, regularity, engagement, and reach stay at 0 and one tip says why. That happens for protected accounts and failed timeline calls. A button under the tips, “How to improve my score” (如何提高评分), opens a short note that the step-by-step guide is in the next update. It follows the page language.

The post stats under the score are the best view count, the median (typical) view count, best ÷ typical, and typical views ÷ followers. Reposts are left out.

## Demo mode

With no `X_BEARER_TOKEN`, every handle except `demo_limited` uses one small-account sample (score 41, fair). Search and suggestions pass, ghost replies pass, and reply deboost stays unknown. `@Ashen6tooatt` shows the display name Ashen on that sample. `demo_limited` is a new account with a poor ratio and almost no reach (score 17, weak) and shows failed suggestion and search checks.

The yellow banner says the numbers are sample data. They are not a live reading of the account.

## Run it locally

Node 22 is what CI uses. Node 20 or newer should be fine.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Try a handle, then open the result on a narrow window. Toggle 中文. The address bar should gain `?lang=zh`. Share to X should open a draft, not publish it.

```bash
npm test
npm run lint
npm run typecheck
```

To call X from your own machine, copy the example env file and paste the real token into the copy:

```bash
cp .env.example .env.local
```

`.env.local` and every other `.env.*` file (except `.env.example`) are gitignored. Leave the token empty to stay in demo mode.

## Deploy on Vercel

1. Sign in at [console.x.com](https://console.x.com) with the X account that will own the app. Accept the developer agreement and create an app.
2. Copy the app **Bearer Token**. That is the only secret this site uses.
3. X sells API v2 as pay-per-use credits. As of late 2026 the public rates used here are **$0.010 per user read** and **$0.005 per post read**. There is no free tier on the current pricing page. Failed calls are not billed, and X dedupes the same post or user read inside one UTC day.
4. One cold check, if every call returns a full page, is about **$0.31**:
   - 1 user lookup + up to 10 users from user search
   - up to 10 timeline posts + up to 10 search posts
   - up to 2 conversation searches, 10 posts each
   An exact handle usually returns fewer rows, so a typical check is a few cents. Set a monthly spending cap in the X console before the site is public.
5. Import this GitHub repo at [vercel.com](https://vercel.com). Framework preset: Next.js. No extra build command.
6. Add an environment variable. The name has to be exactly `X_BEARER_TOKEN`. Paste the bearer token as the value. Apply it to Production.
7. Optional: `CHECK_CACHE_TTL_SECONDS` (default `900`).
8. Deploy, then open the site and check a handle. The demo banner should be gone. If X rejects the token, the page says so instead of inventing a ban.

Redeploy after changing the variable. Vercel only exposes it to the server.

## Where the code lives

| File | What Ku would point at |
| --- | --- |
| `lib/parse-handle.ts` | Turns the text box into a handle |
| `lib/x-client.ts` | The HTTP calls. The token never leaves the server |
| `lib/parse-x.ts` | Turns X JSON into users and posts |
| `lib/checks.ts` | The four verdicts |
| `lib/score.ts` | The 0–100 score and the tips |
| `lib/demo.ts` | Sample snapshots used with no token |
| `lib/run-check.ts` | Demo vs live, plus the cache |
| `lib/i18n.ts` | Every English and Chinese sentence |
| `lib/share.ts` | The draft text and the hashtag for each language |
| `app/r/[handle]/page.tsx` | The shareable result page |
| `components/result-view.tsx` | The screen people see |

## Limits

- No official shadowban flag exists. A result is what one API read showed at that minute.
- Search suggestions are an approximation, and often Unknown with a bearer token.
- Search and ghost replies only see 7 days, and ghost replies are a weak signal.
- Reply deboosting cannot be measured with the official API. It stays Unknown.
- View counts and the blue check are whatever the user object and post metrics include. Business verification is not scored as Premium.
- The server cache is per running instance. A new Vercel instance starts empty.
- History never leaves the browser.
- Daily monitoring, email alerts, and paid plans are not in v1.
- The site does not log the bearer token. Do not commit `.env`, any `.env.*` file such as `.env.local` or `.env.production`, or a real token. Only `.env.example` is tracked.

## 中文

这是一个检查 X 账号是否限流的网站。默认界面是英文，右上角可以切到简体中文。分享链接会带上 `?lang=zh` 或 `?lang=en`，对方打开时就是当时的语言。英文分享带 `#shadowban`，中文分享带 `#限流`。网站不会替你发帖。

四项检查：

1. **搜索建议**：用官方用户搜索近似下拉列表。令牌如果没权限，就标未知，不猜。
2. **搜索限制**：看近 7 天的帖子还在不在 `from:用户名` 的搜索里。太新、太旧、只有转帖、或是保护账号，都标未知。
3. **回复隐藏**：看近期回复能否在对话搜索里找到。搜索结果是空的，不算隐藏。账号已经搜索受限时，这一项也不硬判。
4. **回复降权**：要比较「最新」和默认排序。官方 API 给不出这两份名单，所以这一项固定是未知。页面上写了自己核对的步骤。

账号分是资料、粉丝量、账龄、蓝标、发帖规律、互动率、触达，加起来 100 分。粉丝数、触达和互动按对数计，账龄和蓝标权重较低。小账号或新账号大约 20–45 分，中等账号大约 50–70 分，80 分以上很少见。它和上面的可见度结论是两件事。评分旁边的「如何提高评分」目前只说明分步指南会在下次更新加上。

没有 `X_BEARER_TOKEN` 时是演示模式，用样例数据走同一套规则。上线时在 Vercel 的环境变量里加入同名的 Bearer Token。X 的 API 按量计费，用户读取大约 $0.01，帖子读取大约 $0.005，一次查满页大约 $0.31，一般只会用到几美分。请在 X 后台设好消费上限。
