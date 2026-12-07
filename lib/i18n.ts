import { formatPercent, formatRate, ageParts } from "./format";
import type { Lang } from "./locale";
import { FACTOR_MAX } from "./score";
import type {
  CheckId,
  CheckVerdict,
  FactorId,
  ProbeError,
  ProfilePiece,
  ReasonCode,
  ScoreTip,
  VerifiedType,
  VisibilityHeadline,
} from "./types";

const enReasons = {
  suggestion_found:
    "The handle appeared in official user search. That is profile search, not the dropdown under the search box, so the check is an approximation.",
  suggestion_missing:
    "The account exists, and official user search did not return this handle on the first page. That approximates a search-suggestion ban.",
  suggestion_endpoint_unavailable:
    "Official user search did not accept this app token. Search suggestions stay Unknown. The typing dropdown is outside app-only access.",
  suggestion_error:
    "User search did not return a usable result (permission, quota, or network). This check stays Unknown.",
  search_posts_indexed: "Recent search returned posts from this account. Those posts are in the public search index.",
  search_posts_missing:
    "The timeline has public posts old enough to index, and recent search returned none of them.",
  search_no_posts: "There is no public post to compare with search.",
  search_only_reposts:
    "The posts we could read are reposts. X search does not list reposts, so they cannot prove a search ban.",
  search_too_fresh: "The public posts we could read are under 15 minutes old. Search may still be indexing them.",
  search_too_old: "The public posts we could read are older than 7 days. Official recent search covers 7 days.",
  search_window_gap:
    "The posts we could read are either under 15 minutes old or older than 7 days, outside the window recent search can judge.",
  search_protected:
    "This account is protected. Public search cannot show its posts. A protected account stays Unknown here.",
  search_error: "Recent search or the timeline did not return a usable result. This check stays Unknown.",
  ghost_reply_indexed:
    "A recent reply showed up in conversation search, so it is in the public index. That is a weaker signal than opening the thread in the app.",
  ghost_reply_missing:
    "Conversation search returned other posts from this account in the thread and left this reply out. That is a weak signal of a hidden reply.",
  ghost_no_replies: "There is no recent reply to test. Hidden replies and reply deboosting both need a reply.",
  ghost_too_fresh: "The recent replies are under 15 minutes old, so the index may still be catching up.",
  ghost_replies_too_old: "The replies we could read are older than 7 days, outside official recent search.",
  ghost_window_gap: "The replies we could read fall outside the 15-minute to 7-day window.",
  ghost_inconclusive:
    "Conversation search came back empty for the replies we checked. An empty page can be a hidden reply or a reply the index never picked up, so this stays Unknown.",
  ghost_skipped_search_ban:
    "Search already failed for this account, so a missing reply cannot be separated from the search ban.",
  ghost_protected: "This account is protected, so public conversation search cannot see its replies.",
  ghost_error: "The reply check did not get a usable response from the API.",
  deboost_ranked_visible: "A sampled reply was in the chronological thread and in the default ranked view.",
  deboost_ranked_hidden:
    "A sampled reply was in the chronological thread and missing from the default ranked view. That pattern is reply deboosting.",
  deboost_api_has_no_rank:
    "The official API does not say where a reply ranks, and it does not separate the default view from Latest. This check stays Unknown.",
  deboost_no_replies: "There is no recent reply to place in a thread.",
  deboost_too_fresh: "The recent replies are under 15 minutes old.",
  deboost_replies_too_old: "The replies we could read are older than 7 days.",
  deboost_window_gap: "The replies we could read fall outside the window we can judge.",
  deboost_protected: "This account is protected, so its replies are outside public threads.",
  deboost_error: "Replies could not be read, so ranking could not be judged.",
  deboost_inconclusive: "The ranking sample was incomplete, so this check stays Unknown.",
} satisfies Record<ReasonCode, string>;

const zhReasons = {
  suggestion_found: "用户搜索返回了这个用户名。这是用户搜索，不是搜索框下方的下拉列表，所以只能近似判断。",
  suggestion_missing: "账号存在，但用户搜索的第一页没有这个用户名。这可以近似看成搜索建议限制。",
  suggestion_endpoint_unavailable: "官方用户搜索没有接受这个 App 令牌。搜索建议保持未知。输入时的下拉列表不在仅 App 权限里。",
  suggestion_error: "用户搜索这次没有返回可用结果（权限、额度或网络）。这一项保持未知。",
  search_posts_indexed: "近期搜索返回了这个账号的帖子，说明这些帖子在公开搜索索引里。",
  search_posts_missing: "时间线上有已经够久、可以进索引的公开帖，近期搜索却一条都没有返回。",
  search_no_posts: "没有可供和搜索对比的公开帖。",
  search_only_reposts: "读到的帖子都是转帖。X 的搜索不列出转帖，所以转帖不能证明搜索限制。",
  search_too_fresh: "读到的公开帖还不到 15 分钟。搜索索引可能还没跟上。",
  search_too_old: "读到的公开帖都早于 7 天。官方近期搜索只覆盖 7 天。",
  search_window_gap: "读到的帖子要么不到 15 分钟，要么已经超过 7 天，落在近期搜索能判断的窗口外面。",
  search_protected: "这是保护账号。公开搜索看不到它的帖子。保护账号在这里保持未知。",
  search_error: "近期搜索或时间线没有返回可用结果。这一项保持未知。",
  ghost_reply_indexed: "一条近期回复出现在对话搜索里，说明它在公开索引中。这比在 App 里打开对话要弱。",
  ghost_reply_missing: "对话搜索返回了这个账号在该对话里的其他帖，却没有这条回复。这是回复被隐藏的弱证据。",
  ghost_no_replies: "没有近期回复可以测。回复隐藏和回复降权都需要一条回复。",
  ghost_too_fresh: "近期回复还不到 15 分钟，索引可能还没跟上。",
  ghost_replies_too_old: "读到的回复都早于 7 天，超出官方近期搜索的范围。",
  ghost_window_gap: "读到的回复落在 15 分钟到 7 天这个窗口外面。",
  ghost_inconclusive: "抽查的回复在对话搜索里是空的。空结果可能是被隐藏，也可能是索引里本来就没有，所以保持未知。",
  ghost_skipped_search_ban: "这个账号的搜索已经未通过，缺少的回复没法从搜索限制里分开。",
  ghost_protected: "这是保护账号，公开的对话搜索看不到它的回复。",
  ghost_error: "回复检查没有从接口拿到可用结果。",
  deboost_ranked_visible: "抽查的回复既在按时间排序的对话里，也在默认排序里。",
  deboost_ranked_hidden: "抽查的回复在按时间排序的对话里，却不在默认排序里。这个形态就是回复降权。",
  deboost_api_has_no_rank: "官方 API 不提供回复排在第几，也分不开默认视图和「最新」。这一项保持未知。",
  deboost_no_replies: "没有近期回复可以放进对话里看。",
  deboost_too_fresh: "近期回复还不到 15 分钟。",
  deboost_replies_too_old: "读到的回复都早于 7 天。",
  deboost_window_gap: "读到的回复落在这次能判断的窗口外面。",
  deboost_protected: "这是保护账号，回复不在公开对话里。",
  deboost_error: "回复没有读到，排序无法判断。",
  deboost_inconclusive: "排序样本不完整，这一项保持未知。",
} satisfies Record<ReasonCode, string>;

const enPieces: Record<ProfilePiece, string> = {
  name: "a display name different from the handle",
  bio: "a bio of about 20 characters that says who you are",
  location: "a location",
  url: "a website",
  avatar: "a custom avatar",
};

const zhPieces: Record<ProfilePiece, string> = {
  name: "一个和用户名不同的显示名",
  bio: "大约 20 字的简介，写清你是谁",
  location: "所在地",
  url: "网站",
  avatar: "自定义头像",
};

const en = {
  brand: "xianliu-check",
  tagline: "Visibility checks for X",
  languageLabel: "Language",
  skip: "Skip to content",
  heroTitle: "Can other people still see your posts?",
  heroBody:
    "Enter a handle. Four checks: search suggestions, search, hidden replies, and reply deboosting. When the evidence is thin, the status is Unknown.",
  handleLabel: "X handle or profile URL",
  handlePlaceholder: "@handle or a profile URL",
  submit: "Check",
  errorEmpty: "Enter a handle.",
  errorInvalid: "That does not look like an X handle or profile URL.",
  examples: "Examples",
  exampleOwner: "@Ashen6tooatt",
  exampleLimited: "Restricted sample",
  demoHome:
    "Demo mode is on. Any handle runs on sample data. The restricted sample shows what failed checks look like.",
  howTitle: "What each check is looking at",
  checkTitle: {
    suggestion: "Search suggestions",
    search: "Search ban",
    ghost: "Ghost replies",
    deboost: "Reply deboost",
  } satisfies Record<CheckId, string>,
  checkMeaning: {
    suggestion: "When someone types the handle, does the account still show up in search suggestions?",
    search: "When someone searches from:handle, do recent posts still come back?",
    ghost: "After you reply, can other people still find that reply in the conversation?",
    deboost: "Is the reply still in the thread, but pushed down or tucked behind Show more replies?",
  } satisfies Record<CheckId, string>,
  checkReliability: {
    suggestion:
      "We can see whether official user search returns this exact handle. We cannot see the personalized dropdown each person gets while typing. If that endpoint refuses the app token, the result is Unknown.",
    search:
      "We can see whether posts from the last 7 days show up in official recent search. Posts under 15 minutes old are left out, and reposts are left out, because search does not list them. A pass or a fail is a direct read of that index.",
    ghost:
      "We can see whether a recent reply appears in conversation search. We call it hidden only when that search returns other posts from the same account in the thread and omits the reply. An empty result stays Unknown. This is weaker than opening the thread.",
    deboost:
      "Reply deboosting means the reply is in Latest and missing from the default view. The official API does not return those two orderings. This version marks the check Unknown and shows how to look yourself.",
  } satisfies Record<CheckId, string>,
  manualTitle: "Check it yourself",
  manual: {
    suggestion: [
      "Use a second account that does not follow this one, or a private window.",
      "Type the handle in the search box and wait before pressing enter.",
      "If the dropdown has no matching account, while the profile URL still opens, that is a search-suggestion limit.",
    ],
    search: [
      "In a private window, open a search for from:handle and choose Latest.",
      "If the profile has original posts older than 15 minutes and the search lists none, that is a search limit.",
      "Reposts never show in that search, so a timeline of only reposts does not prove a ban.",
    ],
    ghost: [
      "Find a recent reply this account posted on someone else's post.",
      "Open that conversation in a private window.",
      "If the reply is missing from both the default order and Latest, while its own link still opens, that is a hidden reply.",
    ],
    deboost: [
      "Open the same conversation in a private window.",
      "Switch to Latest. The reply should be there.",
      "Switch back to the default order. If it is gone, or it appears only after Show more replies, that is reply deboosting.",
    ],
  } satisfies Record<CheckId, string[]>,
  reasons: enReasons,
  status: { pass: "Pass", fail: "Fail", unknown: "Unknown" },
  confidence: { high: "Direct", medium: "Approx.", low: "Weak", none: "No call" },
  confidenceHelp: {
    high: "Direct read of the official search index",
    medium: "Approximation of what the app shows",
    low: "Weak evidence from conversation search",
    none: "No conclusion from this read",
  },
  verdict: {
    clear: "No shadowban detected",
    restricted: "Shadowban signals found",
    partial: "No clear shadowban",
    unmeasurable: "Visibility could not be measured",
  } satisfies Record<VisibilityHeadline, string>,
  scoreTitle: "Account score",
  scoreBody:
    "Seven parts add up to 100. Followers, reach, and engagement use a log scale, so small or new accounts usually land under 50, and 80 or above is uncommon. The four checks above are the visibility result.",
  tipsLead: "Ways to pick up {n} points",
  improveScore: "How to improve my score",
  improveSoon: "A step-by-step improvement guide is in the next update.",
  improveClose: "Close",
  breakdown: "Point breakdown",
  factor: {
    profile: "Profile",
    ratio: "Followers",
    age: "Account age",
    premium: "Premium",
    regularity: "Posting regularity",
    engagement: "Engagement",
    reach: "Reach",
  } satisfies Record<FactorId, string>,
  unreadable: "Not read",
  band: { weak: "Weak", fair: "Fair", steady: "Steady", strong: "Strong" },
  statsTitle: "Recent posts",
  statBest: "Best post views",
  statTypical: "Typical post views",
  statRatio: "Best ÷ typical",
  statReach: "Followers reached",
  statsEmpty: "View counts were not on the posts we read.",
  statsSample: "Median of {n} posts that included view counts. Reposts are left out.",
  followers: "{n} followers",
  following: "{n} following",
  postCount: "{n} posts",
  protected: "Protected",
  verified: { blue: "Blue", business: "Business", government: "Government", none: "No blue check" },
  openOnX: "Open on X",
  demoMark: "Demo",
  demoBanner:
    "Demo mode. No X_BEARER_TOKEN is set, so these numbers and verdicts come from built-in sample data run through the real rules. They are not a live reading of this account.",
  demoLimitedHint: "See the restricted sample.",
  liveNote: "Live read of the official X API.",
  cachedNote: "Served from the 15-minute cache.",
  readAt: "Read at {time}",
  share: "Share to X",
  copyLink: "Copy link",
  copied: "Copied",
  shareNote: "This opens a draft on X. You can edit it. The app does not post for you.",
  notFoundTitle: "No account named @{handle}",
  notFoundBody: "Handles are up to 15 characters: letters, numbers, and underscores.",
  unavailableTitle: "The check could not be finished",
  problems: {
    unauthorized: "X rejected the bearer token. On the host, the variable name is X_BEARER_TOKEN, and the value is the app bearer token from console.x.com.",
    forbidden: "X refused the request. Check that the app is on pay-per-use and that the token can read public posts and users.",
    credits: "X returned a credits error. Add credits in console.x.com, and keep a spending cap on so a public link cannot drain the balance.",
    rate_limited: "X is rate-limiting this app. Wait a minute and try again. A repeated handle inside the cache window does not call X again.",
    network: "The server could not reach api.x.com. Try again shortly.",
    server: "X returned a server error. Try again shortly.",
    bad_response: "X returned a response this app could not read. Try again shortly.",
  } satisfies Record<ProbeError, string>,
  invalidTitle: "That handle cannot be checked",
  invalidBody: "Paste @handle, or a link like https://x.com/handle.",
  historyTitle: "Checks on this device",
  historyEmpty: "No checks yet. Results stay in this browser. They are not uploaded.",
  historyClear: "Clear",
  footer: "Built by Ku (@Ashen6tooatt). The rules are in the README. A share opens a draft and does not post by itself.",
  loading: "Reading public data…",
  errorTitle: "This page failed to render",
  errorBody: "Retry the check. The bearer token stays on the server.",
  retry: "Retry",
  backHome: "Check another handle",
  legend: "Pass means this read found the account or the post. Fail means this read found it missing. Unknown means the evidence was too thin to call.",
  metaTitle: "xianliu-check",
  metaDescription:
    "Check whether an X account is missing from search or from replies. Thin evidence stays Unknown.",
  resultTitle: "{handle} visibility check",
  resultDescription: "Search suggestions, search ban, ghost replies, and reply deboosting.",
};

const zh: typeof en = {
  brand: "xianliu-check",
  tagline: "X 可见度检测",
  languageLabel: "语言",
  skip: "跳到内容",
  heroTitle: "别人还看得到你的帖子吗？",
  heroBody: "输入用户名。四项检查：搜索建议、搜索、回复隐藏、回复降权。证据不够时，结果是未知。",
  handleLabel: "X 用户名或主页链接",
  handlePlaceholder: "@用户名或主页链接",
  submit: "检测",
  errorEmpty: "请输入用户名。",
  errorInvalid: "这不像 X 的用户名或主页链接。",
  examples: "示例",
  exampleOwner: "@Ashen6tooatt",
  exampleLimited: "受限样例",
  demoHome: "当前是演示模式。任何用户名都用样例数据。受限样例用来展示未通过的样子。",
  howTitle: "每一项在看什么",
  checkTitle: {
    suggestion: "搜索建议限制",
    search: "搜索限制",
    ghost: "回复隐藏",
    deboost: "回复降权",
  },
  checkMeaning: {
    suggestion: "别人输入这个用户名时，搜索建议里还会不会出现这个账号？",
    search: "别人搜索 from:用户名 时，近期帖子还在不在？",
    ghost: "你回复别人之后，别人在对话里还能不能找到这条回复？",
    deboost: "回复还在对话里，但被排到后面，或者要点「显示更多回复」才出现？",
  },
  checkReliability: {
    suggestion: "我们能看到官方用户搜索是否返回这个准确用户名。我们看不到每个人输入时各自的下拉列表。如果这个接口拒绝 App 令牌，结果就是未知。",
    search: "我们能看到近 7 天的帖子是否出现在官方近期搜索里。不到 15 分钟的帖子不算，转帖也不算，因为搜索本来就不列出转帖。通过或未通过，都是对这个索引的直接读取。",
    ghost: "我们能看到一条近期回复是否出现在对话搜索里。只有当这次搜索返回了该账号在同一对话里的其他帖、却漏掉这条回复时，才判为隐藏。空结果保持未知。这比直接打开对话要弱。",
    deboost: "回复降权指的是：回复在「最新」里，却不在默认视图里。官方 API 不返回这两种排序。这一版把该项标为未知，并写上你可以自己看的步骤。",
  },
  manualTitle: "自己核对",
  manual: {
    suggestion: [
      "换一个没有关注这个账号的号，或打开无痕窗口。",
      "在搜索框输入用户名，先不要回车。",
      "下拉里没有对应账号，但主页链接能打开，这就是搜索建议限制。",
    ],
    search: [
      "在无痕窗口打开 from:用户名 的搜索，选「最新」。",
      "主页上有超过 15 分钟的原创帖，搜索却一条都没有，这就是搜索限制。",
      "转帖本来就不会出现在这个搜索里，只有转帖说明不了问题。",
    ],
    ghost: [
      "找到这个账号最近回复别人的一条。",
      "在无痕窗口打开那条对话。",
      "默认排序和「最新」里都没有这条回复，但它自己的链接还能打开，这就是回复隐藏。",
    ],
    deboost: [
      "在无痕窗口打开同一条对话。",
      "切到「最新」，回复应该在。",
      "切回默认排序。如果不见了，或者要点「显示更多回复」才出现，这就是回复降权。",
    ],
  },
  reasons: zhReasons,
  status: { pass: "通过", fail: "未通过", unknown: "未知" },
  confidence: { high: "直接", medium: "近似", low: "弱", none: "无结论" },
  confidenceHelp: {
    high: "直接读到了官方搜索索引",
    medium: "对 App 里所见的近似",
    low: "来自对话搜索的弱证据",
    none: "这次读数给不出结论",
  },
  verdict: {
    clear: "未检测到限流",
    restricted: "检测到限流",
    partial: "未发现明确限流",
    unmeasurable: "这次无法判断可见度",
  },
  scoreTitle: "账号分",
  scoreBody:
    "七项加起来是 100 分。粉丝数、触达和互动按对数计分，小账号或新账号通常到不了 50，80 分以上很少见。上面的四项检查才是可见度结论。",
  tipsLead: "这些部分还空着 {n} 分",
  improveScore: "如何提高评分",
  improveSoon: "分步提升指南会在下次更新里加上。",
  improveClose: "关闭",
  breakdown: "分数明细",
  factor: {
    profile: "资料完整",
    ratio: "粉丝量",
    age: "账号年龄",
    premium: "Premium",
    regularity: "发帖规律",
    engagement: "互动率",
    reach: "触达",
  },
  unreadable: "未读到帖子",
  band: { weak: "弱", fair: "中等", steady: "稳健", strong: "强" },
  statsTitle: "近期帖子",
  statBest: "最高浏览",
  statTypical: "典型浏览",
  statRatio: "最高 ÷ 典型",
  statReach: "触达粉丝比例",
  statsEmpty: "读到的帖子里没有浏览量。",
  statsSample: "有浏览量的 {n} 条帖子取中位数。转帖不计入。",
  followers: "{n} 粉丝",
  following: "{n} 关注",
  postCount: "{n} 帖子",
  protected: "保护账号",
  verified: { blue: "蓝标", business: "企业认证", government: "政府认证", none: "无蓝标" },
  openOnX: "在 X 上打开",
  demoMark: "演示",
  demoBanner: "演示模式。没有配置 X_BEARER_TOKEN，下面的数字和结论来自内置样例，并走了同一套规则。这不是该账号的实时检测。",
  demoLimitedHint: "查看受限样例。",
  liveNote: "来自 X 官方 API 的实时读取。",
  cachedNote: "来自 15 分钟缓存。",
  readAt: "读取时间 {time}",
  share: "分享到 X",
  copyLink: "复制链接",
  copied: "已复制",
  shareNote: "这会打开 X 上的草稿。你可以改文案。本站不会替你发帖。",
  notFoundTitle: "没有叫 @{handle} 的账号",
  notFoundBody: "用户名最多 15 位，只能是字母、数字和下划线。",
  unavailableTitle: "这次检测没有完成",
  problems: {
    unauthorized: "X 拒绝了 Bearer Token。托管平台上的变量名是 X_BEARER_TOKEN，值是 console.x.com 里该 App 的 Bearer Token。",
    forbidden: "X 拒绝了请求。请确认 App 开了按量计费，并且令牌可以读取公开帖子和用户。",
    credits: "X 返回了额度错误。请到 console.x.com 充值，并设置消费上限，避免公开链接把余额用完。",
    rate_limited: "X 暂时限制了这个 App 的请求频率。等一分钟再试。缓存时间内重复查询同一个用户名不会再次请求 X。",
    network: "服务器连不上 api.x.com。请稍后再试。",
    server: "X 返回了服务器错误。请稍后再试。",
    bad_response: "X 的返回内容无法读取。请稍后再试。",
  },
  invalidTitle: "这个用户名无法检测",
  invalidBody: "粘贴 @用户名，或 https://x.com/用户名 这样的链接。",
  historyTitle: "这台设备上的检测",
  historyEmpty: "还没有记录。结果只留在这个浏览器里，不会上传。",
  historyClear: "清除",
  footer: "作者 Ku（@Ashen6tooatt）。规则写在 README 里。分享只会打开草稿，不会自动发帖。",
  loading: "正在读取公开数据…",
  errorTitle: "页面渲染失败",
  errorBody: "可以重试。Bearer Token 只留在服务器上。",
  retry: "重试",
  backHome: "检测另一个用户名",
  legend: "通过表示这次读到了账号或帖子。未通过表示这次确认缺失。未知表示证据不够，不下结论。",
  metaTitle: "限流检测 · xianliu-check",
  metaDescription: "检查 X 账号是否从搜索或回复里消失。证据不够就标为未知。",
  resultTitle: "{handle} 的可见度检测",
  resultDescription: "搜索建议、搜索限制、回复隐藏、回复降权。",
};

export type Dictionary = typeof en;

export function dictionary(lang: Lang): Dictionary {
  return lang === "zh" ? zh : en;
}

export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = vars[key];
    return value === undefined ? "" : String(value);
  });
}

export function countsLine(
  lang: Lang,
  counts: { pass: number; fail: number; unknown: number },
): string {
  if (lang === "zh") {
    return `${counts.pass} 项通过，${counts.fail} 项未通过，${counts.unknown} 项未知。未知不计入限流。`;
  }
  return `${counts.pass} passed, ${counts.fail} failed, ${counts.unknown} unknown. Unknown stays out of the ban call.`;
}

export function evidenceCopy(lang: Lang, verdict: Pick<CheckVerdict, "reason" | "sample" | "hit">): string {
  const base = dictionary(lang).reasons[verdict.reason];
  if (verdict.sample === undefined) return base;
  const hit = verdict.hit ?? 0;
  const extra =
    lang === "zh"
      ? `这次看了 ${verdict.sample} 条，对上 ${hit} 条。`
      : `Sampled ${verdict.sample}, matched ${hit}.`;
  return `${base} ${extra}`;
}

function listPieces(lang: Lang, pieces: ProfilePiece[]): string {
  const names = pieces.map((piece) => (lang === "zh" ? zhPieces[piece] : enPieces[piece]));
  return new Intl.ListFormat(lang === "zh" ? "zh-CN" : "en", {
    style: "long",
    type: "conjunction",
  }).format(names);
}

export function tipCopy(lang: Lang, tip: ScoreTip): string {
  if (tip.id === "posts_unreadable") {
    return lang === "zh"
      ? "帖子没有读到，所以发帖规律、互动率和触达记 0 分。保护账号或时间线请求失败会这样。这并不说明该账号没发过帖。"
      : "Posts could not be read, so regularity, engagement, and reach stay at 0. A protected account or a failed timeline request does that. It does not by itself mean the account never posts.";
  }

  const max = FACTOR_MAX[tip.id];
  const points = max - tip.gap;

  if (tip.id === "profile") {
    const pieces = listPieces(lang, tip.missingProfile);
    return lang === "zh"
      ? `资料还空着 ${tip.gap} 分，缺的是：${pieces}。`
      : `Profile is short ${tip.gap} points. Still open: ${pieces}.`;
  }

  if (tip.id === "ratio") {
    const ratio = tip.following === 0 ? null : (tip.followers / tip.following).toFixed(2);
    return lang === "zh"
      ? `现在是 ${tip.followers} 粉丝、${tip.following} 关注${ratio ? `（大约 ${ratio}）` : ""}。这一项是 ${points}/${max}。粉丝数按对数计，接近一百万时才到顶。关注比低于 2 会把分数压住。多发原创、多回复，比继续加关注更能把比例拉上来。`
      : `${tip.followers} followers and ${tip.following} following${ratio ? ` (about ${ratio})` : ""}. This part is ${points}/${max}. Points follow a log scale of followers and level off near one million. A ratio under 2 followers per follow holds them down. Original posts and replies move it more than following more accounts.`;
  }

  if (tip.id === "age") {
    const days = tip.ageDays === null ? null : Math.max(0, Math.floor(tip.ageDays));
    return lang === "zh"
      ? `账号年龄这一项是 ${points}/${max}。分数按对数上升，大约八年到顶。${days === null ? "这次没有读到注册时间。" : `大约 ${days} 天。`}`
      : `Account age is ${points}/${max}. Points rise on a log scale and level off around eight years.${days === null ? " Created date was missing." : ` About ${days} days.`}`;
  }

  if (tip.id === "premium") {
    return lang === "zh"
      ? `蓝标这一项是 ${max} 分。企业认证和政府认证会显示在资料上，不计入这 ${max} 分。可见度结论看上面的四项检查。`
      : `Blue verification is the ${max} points in this part. Business and government badges show on the profile as their own kind of verification. The four checks above carry the visibility result.`;
  }

  if (tip.id === "regularity") {
    return lang === "zh"
      ? `近 7 天有 ${tip.postsIn7d} 条原创（含回复）。这一项按对数计，满 7 条是 ${max} 分，现在是 ${points}/${max}。`
      : `${tip.postsIn7d} original posts in the last 7 days, replies included. This part reaches ${max} at 7 posts, on a log scale. It is ${points}/${max} now.`;
  }

  if (tip.id === "engagement") {
    const rate = formatRate(tip.engagementRate);
    return lang === "zh"
      ? rate
        ? `抽到的帖子里，大约 ${rate} 的浏览变成了赞、回复、转发或引用。这一项是 ${points}/${max}。互动率按对数计，从 0.2% 到 8%，浏览量太少填不满这一项。`
        : `这些帖子没有浏览量，互动这项用了更弱的替代算法，现在是 ${points}/${max}。`
      : rate
        ? `About ${rate} of views on the sampled posts became a like, reply, repost, or quote. This part is ${points}/${max}. It follows a log scale from 0.2% to 8%, and a small view count cannot fill it.`
        : `Those posts had no view counts, so engagement uses a weaker stand-in. It is ${points}/${max}.`;
  }

  const share = formatPercent(tip.reachShare);
  return lang === "zh"
    ? share
      ? `一条典型帖子大约触达 ${share} 的粉丝。这一项是 ${points}/${max}。其中大部分看的是浏览量的对数，小账号即使比例高，分数也上不去。`
      : `没有浏览量，触达这一项记 0 分。`
    : share
      ? `A typical post in the sample reached about ${share} of followers. This part is ${points}/${max}. Most of it follows the log of the view count, so a high percentage of a small audience stays low.`
      : `View counts were missing, so reach stays at 0.`;
}

export function ageLabel(lang: Lang, days: number | null): string | null {
  const parts = ageParts(days);
  if (!parts) return null;
  if (lang === "zh") {
    if (parts.unit === "year") return `${parts.value} 年`;
    if (parts.unit === "month") return `${parts.value} 个月`;
    return `${parts.value} 天`;
  }
  if (parts.unit === "year") return parts.value === 1 ? "1 year" : `${parts.value} years`;
  if (parts.unit === "month") return parts.value === 1 ? "1 month" : `${parts.value} months`;
  return parts.value === 1 ? "1 day" : `${parts.value} days`;
}

export function verifiedLabel(lang: Lang, type: VerifiedType | null): string {
  const labels = dictionary(lang).verified;
  if (type === "blue" || type === "business" || type === "government") return labels[type];
  return labels.none;
}
