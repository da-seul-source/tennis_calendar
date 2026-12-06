// 🎾 테니스 캘린더 위젯 (Scriptable 앱용)
// 홈 화면에 다가오는 테니스 일정과 정산(받을 돈 / 보낼 돈)을 보여 준다. 탭하면 테니스 캘린더가 열린다.
// 위젯 편집 → Parameter 에 "서나" 라고 적으면 서나 캘린더를 보여 준다. 비워 두면 다슬 캘린더.

const CALS = {
  dasul: {
    name: "테니스", me: "정다슬",
    project: "tennis-calendar-38db5", key: "AIzaSyATi60d6qrMfEwjI7ZhEUqmam82yvgfrp0",
    url: "https://da-seul-source.github.io/tennis_calendar/",
    accent: "#DDF77E", tint: "#F3FCD6", tintFg: "#4F7A08", on: "#2F4200"
  },
  seona: {
    name: "테니스", me: "신선화",
    project: "ssh-tennis-calendar", key: "AIzaSyDiJlELeFnFtxFiDsVta5vt2vW5Kqy3RR8",
    url: "https://da-seul-source.github.io/ssh-tennis-calendar/",
    accent: "#FFF38F", tint: "#FFFCDF", tintFg: "#7A6C00", on: "#4A4300"
  }
};
const param = String(args.widgetParameter || "").trim();
const C = /서나|선화|ssh|seona/i.test(param) ? CALS.seona : CALS.dasul;

const FG = new Color("#1F2329"), FG2 = new Color("#6B7280"), FG3 = new Color("#A9AFB8");
const SUN = new Color("#D4605A"), GIVE = new Color("#B4661A");
const DOW = ["일", "월", "화", "수", "목", "금", "토"];

/* ---------- 데이터 ---------- */
function val(v) {
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("booleanValue" in v) return v.booleanValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("mapValue" in v) { const o = {}; const f = v.mapValue.fields || {}; for (const k in f) o[k] = val(f[k]); return o; }
  return undefined;
}
function num(v) { const n = parseInt(v, 10); return isFinite(n) && n > 0 ? n : 0; }

async function loadEvents() {
  const url = "https://firestore.googleapis.com/v1/projects/" + C.project + "/databases/(default)/documents/events?pageSize=300&key=" + C.key;
  const out = [];
  let token = "";
  do {
    const req = new Request(url + (token ? "&pageToken=" + encodeURIComponent(token) : ""));
    const res = await req.loadJSON();
    (res.documents || []).forEach(d => {
      const f = {}; for (const k in d.fields) f[k] = val(d.fields[k]);
      const parts = (f.participants || []).filter(p => p && p.name).sort((a, b) => (a.at || 0) - (b.at || 0));
      const ball = typeof f.ball === "boolean" ? f.ball : f.ballOwner === C.me;
      out.push({
        date: f.date || "", start: f.start || "", end: f.end || "",
        place: f.place || "", court: f.court || "",
        capF: num(f.capF), capM: num(f.capM),
        courtFee: num(f.courtFee), ballPrice: num(f.ballPrice), entryFee: num(f.entryFee), myDue: num(f.myDue),
        kind: f.kind === "club" || f.feeMode === "entry" ? "club" : "court", clubTag: f.clubTag || "",
        mine: typeof f.mine === "boolean" ? f.mine : f.host === C.me,
        host: f.host || "", ballOwner: ball ? C.me : (f.ballOwner || ""), ball: ball,
        people: parts, names: parts.map(p => p.name),
        paid: f.paid || [], myPaid: !!f.myPaid
      });
    });
    token = res.nextPageToken || "";
  } while (token);
  return out.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
}

/* 오늘 (한국 시간) */
function todayKey() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}
function parse(key) { const p = key.split("-"); return new Date(+p[0], +p[1] - 1, +p[2], 12); }
function dayDiff(key) { return Math.round((parse(key) - parse(todayKey())) / 864e5); }
function rel(key) { const n = dayDiff(key); return n === 0 ? "오늘" : n === 1 ? "내일" : "D-" + n; }
function md(key) { const d = parse(key); return (d.getMonth() + 1) + "/" + d.getDate() + "(" + DOW[d.getDay()] + ")"; }
function won(n) { return Math.round(n).toLocaleString("ko-KR") + "원"; }
function title(e) { return (e.place || "장소 미정") + (e.court ? " " + e.court : ""); }

/* 정산 계산: 앱과 같다 ((코트비+캔볼) ÷ 인원, 10원 단위 올림, 캔볼 가져온 사람은 캔볼 값 빼고) */
function due(e, name) {
  const n = e.names.length, total = e.courtFee + e.ballPrice;
  if (!n || !total) return 0;
  const per = Math.ceil(total / n / 10) * 10;
  return per - (e.ballPrice && name === e.ballOwner ? e.ballPrice : 0);
}
function settle(events) {
  let get = 0, give = 0, cnt = 0;
  events.forEach(e => {
    if (e.mine && e.kind !== "club") {
      const left = e.names.filter(n => n !== C.me && e.paid.indexOf(n) < 0);
      if (left.length) cnt++;
      left.forEach(n => { get += Math.max(0, due(e, n)); });
    } else if (!e.mine && !e.myPaid) {
      cnt++;
      give += e.kind === "club" ? e.entryFee : e.myDue;
    }
  });
  return { get, give, cnt };
}
/* 인원 부족: "남 1명 부족" */
function shortText(e) {
  const cap = e.capF + e.capM;
  if (!cap || e.names.length >= cap) return "";
  const f = e.people.filter(p => p.gender === "F").length, m = e.people.filter(p => p.gender === "M").length;
  const left = cap - e.names.length;
  let nF = Math.max(0, e.capF - f), nM = Math.max(0, e.capM - m);
  while (nF + nM > left) { if (nF >= nM && nF > 0) nF--; else if (nM > 0) nM--; else break; }
  const parts = [nF ? "여 " + nF : "", nM ? "남 " + nM : ""].filter(Boolean);
  return (parts.length ? parts.join(", ") : left) + "명 부족";
}

/* ---------- 위젯 그리기 ---------- */
function text(stack, s, size, color, weight) {
  const t = stack.addText(s);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight === "medium" ? Font.mediumSystemFont(size) : Font.systemFont(size);
  t.textColor = color;
  t.lineLimit = 1;
  return t;
}
function pill(stack, s, bg, fg) {
  const p = stack.addStack();
  p.backgroundColor = new Color(bg);
  p.cornerRadius = 7;
  p.setPadding(2, 6, 2, 6);
  text(p, s, 10, new Color(fg), "medium");
  return p;
}

function eventRow(w, e, big) {
  const row = w.addStack();
  row.layoutVertically();
  const r1 = row.addStack();
  r1.centerAlignContent();
  text(r1, title(e), big ? 15 : 13, FG, "bold");
  r1.addSpacer(4);
  if (e.ball) text(r1, "🎾", 10, FG, "");
  r1.addSpacer();
  const sh = shortText(e);
  if (sh) { const b = pill(r1, sh, "#FFFFFF", "#D4605A"); b.borderColor = SUN; b.borderWidth = 1; }
  const r2 = row.addStack();
  text(r2, md(e.date) + " " + e.start + (e.end ? "–" + e.end : ""), 11, FG2, "");
  r2.addSpacer(6);
  text(r2, rel(e.date), 11, new Color(C.tintFg), "medium");
}

async function build() {
  const fam = config.widgetFamily || "medium";
  const w = new ListWidget();
  w.backgroundColor = Color.white();
  w.url = C.url;
  w.setPadding(14, 14, 12, 14);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);   // 30분마다 다시

  let events;
  try { events = await loadEvents(); }
  catch (err) {
    text(w, "🎾 " + C.name, 13, FG, "bold");
    w.addSpacer(6);
    text(w, "일정을 불러오지 못했어요.", 11, FG2, "");
    return w;
  }
  const tk = todayKey();
  const up = events.filter(e => e.date >= tk);
  const s = settle(events);

  // 머리줄
  const head = w.addStack();
  head.centerAlignContent();
  text(head, "🎾 " + C.name, fam === "small" ? 12 : 13, FG, "bold");
  head.addSpacer();
  if (s.cnt && fam !== "small") pill(head, "정산 " + s.cnt, "#E89A3C", "#FFFFFF");
  w.addSpacer(fam === "small" ? 8 : 10);

  if (fam === "small") {
    // 작은 위젯: 바로 다음 일정 하나 크게
    const e = up[0];
    if (!e) { text(w, "다가오는 일정이 없어요", 12, FG2, ""); return w; }
    const badge = w.addStack();
    pill(badge, rel(e.date), C.accent, C.on);
    w.addSpacer(6);
    const t = w.addText(title(e)); t.font = Font.boldSystemFont(16); t.textColor = FG; t.lineLimit = 2; t.minimumScaleFactor = 0.8;
    w.addSpacer(2);
    text(w, md(e.date) + " " + e.start, 11, FG2, "");
    const sh = shortText(e);
    if (sh) { w.addSpacer(4); text(w, sh, 10, SUN, "medium"); }
    w.addSpacer();
    if (s.get || s.give) text(w, (s.get ? "받을 " + won(s.get) : "") + (s.get && s.give ? "  " : "") + (s.give ? "보낼 " + won(s.give) : ""), 9, FG2, "");
    return w;
  }

  // 중간·큰 위젯: 일정 목록 + 정산 합계
  const max = fam === "large" ? 5 : 2;
  if (!up.length) text(w, "다가오는 일정이 없어요", 12, FG2, "");
  up.slice(0, max).forEach((e, i) => { if (i) w.addSpacer(fam === "large" ? 10 : 7); eventRow(w, e, fam === "large" && i === 0); });
  if (up.length > max) { w.addSpacer(4); text(w, "외 " + (up.length - max) + "개", 10, FG3, ""); }
  w.addSpacer();

  const foot = w.addStack();
  foot.centerAlignContent();
  const g = foot.addStack(); g.backgroundColor = new Color(C.tint); g.cornerRadius = 8; g.setPadding(4, 8, 4, 8);
  text(g, "받을 돈 " + won(s.get), 11, new Color(C.tintFg), "medium");
  foot.addSpacer(6);
  const v = foot.addStack(); v.backgroundColor = new Color("#FDF1E3"); v.cornerRadius = 8; v.setPadding(4, 8, 4, 8);
  text(v, "보낼 돈 " + won(s.give), 11, GIVE, "medium");
  return w;
}

const widget = await build();
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentMedium();
Script.complete();
