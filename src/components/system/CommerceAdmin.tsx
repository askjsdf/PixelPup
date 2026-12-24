"use client";
import { useEffect, useState } from "react";
import { api, dataUrl } from "./client";
import { usd } from "@/server/system/commerceLayout";
import css from "@/app/checkout/commerce.module.css";
const stage: Record<string, string> = {
  awaiting: "待付款",
  review: "待复核",
  released: "待接单",
  producing: "制作中",
  packing: "合箱质检",
  labelled: "待揽收",
  shipped: "已发货",
  delivered: "已签收",
  cancelled: "已取消",
};
const ticket: Record<string, string> = {
  review: "待受理",
  resign: "等顾客重签",
  refund: "等待退款结果",
  reprint: "补发中",
  closed: "已解决",
  declined: "已拒绝",
};
const reasons: Record<string, string> = {
  art: "改稿",
  address: "改址",
  cancel: "取消",
  replace: "补做",
  refund: "退款",
};
const state: Record<string, string> = {
  queued: "待生成",
  working: "生成中",
  ready: "文件就绪",
  failed: "生成失败",
  obsolete: "已停用",
};
const receipt: Record<string, string> = {
  open: "未付",
  pending: "付款确认中",
  closed: "已关闭",
  paid: "已收款",
  partial: "部分退款",
  review: "资金待核",
  refunded: "已退款",
};
const file = (key: string) => "/api/asset/?production=" + encodeURIComponent(key);
const at = (s: string) => (s ? new Date(s).toLocaleString() : "—");
const error = (e: unknown) => (e instanceof Error ? e.message : "请复核资料");
type Action = (action: string, data?: any) => Promise<void>;
function Production({ o, doIt, refresh }: { o: any; doIt: Action; refresh: () => Promise<void> }) {
  const c = o.current,
    t = o.ticket,
    wh = o.role === "warehouse",
    labelled = o.stage === "labelled";
  const [memo, setMemo] = useState(""),
    [carrier, setCarrier] = useState("Practice Ground"),
    [number, setNumber] = useState("");
  const [photo, setPhoto] = useState<File>(),
    [seal, setSeal] = useState("PP-DEMO-v1");
  const [size, setSize] = useState({ x: 0, y: 0, z: 0, weight: 0 }),
    [address, setAddress] = useState<any>();
  const [cost, setCost] = useState(0),
    [party, setParty] = useState(""),
    [owner, setOwner] = useState("");
  const [warning, setWarning] = useState("");
  const checked = c.checked,
    proofDone = c.reviewed?.length;
  const locked =
    !!o.hold || !o.supply || o.money?.inFlight > 0 || ["open", "lost"].includes(o.money?.dispute);
  const send = (a: string, extra?: any) => doIt(a, { reason: memo, ...extra });
  const label = { carrier: c.carrier, tracking: c.tracking };
  const needMemo = !memo.trim();
  const qc = async () => {
    setWarning("");
    try {
      if (!photo || photo.size > 6 * 1024 * 1024) throw Error("请上传小于 6 MB 的打包照片");
      await send("qc", { ...size, seal, image: await dataUrl(photo) });
    } catch (e) {
      setWarning(error(e));
    }
  };
  const showAddress = async () => {
    try {
      setAddress(await api("commerce.shipping", { id: o.id }));
    } catch (e) {
      setWarning(error(e));
    }
  };
  return (
    <div className="pp-stack">
      <div className="pp-card pp-stack">
        <div className={css.space}>
          <h2>
            {o.pup} · {o.box}
          </h2>
          <span className="pp-chip">
            {stage[o.stage]} · 稿 v{o.revision}
          </span>
        </div>
        <p className="pp-muted">
          单号 {o.id}
          <br />
          当前工单 {o.run} · 盒色 {o.color} · {o.items.length} 件
        </p>
        {!wh && (
          <>
            <div className="pp-row">
              <b>
                {receipt[o.money.status]} · {usd(o.total)}
              </b>
              <span>
                已退 {usd(o.money.refunded)} · 在途 {usd(o.money.inFlight)}
              </span>
              <span>交接期限 {at(o.due)}</span>
            </div>
            <p>
              负责人 {o.owner || "未认领"} · {o.address} · {o.signatures[0].id}
            </p>
            <div className="pp-row">
              <button className="pp-btn small" onClick={() => send("claim")}>
                认领
              </button>
              {o.role === "owner" && (
                <>
                  <input
                    style={{ maxWidth: "22em" }}
                    aria-label="负责人 ID"
                    placeholder="指派给店主或运营 ID"
                    value={owner}
                    onChange={(e) => setOwner(e.target.value)}
                  />
                  <button
                    disabled={!owner.trim()}
                    className="pp-btn small"
                    onClick={() => send("claim", { owner })}
                  >
                    指派
                  </button>
                </>
              )}
            </div>
          </>
        )}
        {o.hold && <p className="pp-error">暂停放行 · {o.hold}</p>}
        {!o.supply && (
          <p className="pp-error">供应或模板版本已变，旧工单不能放行。联系顾客确认新稿或取消。</p>
        )}
        {warning && (
          <p role="alert" className="pp-error">
            {warning}
          </p>
        )}
        <label className="pp-field">
          回执、处理原因或发给顾客的进度说明
          <input
            value={memo}
            maxLength={240}
            onChange={(e) => setMemo(e.target.value)}
            placeholder="填写本次操作的依据，勿含私人资料"
          />
        </label>
        <div className="pp-row">
          <button className="pp-btn small" onClick={refresh}>
            刷新进度
          </button>
          {wh ? (
            <button
              className="pp-btn small danger"
              disabled={needMemo || locked}
              onClick={() => send("isolate")}
            >
              隔离异常件
            </button>
          ) : (
            <>
              {o.paid_at && o.stage !== "cancelled" && (
                <button
                  className="pp-btn small danger"
                  disabled={needMemo}
                  onClick={() => send(c.block ? "resume" : "pause")}
                >
                  {c.block ? "恢复" : "暂停"}
                </button>
              )}
              <button
                className="pp-btn small"
                disabled={needMemo}
                onClick={() => confirm("将上方文字作为进度说明发给演练顾客？") && send("notice")}
              >
                通知延期或异常
              </button>
              {labelled && (
                <button
                  className="pp-btn small danger"
                  disabled={needMemo}
                  onClick={() => send("intercept", label)}
                >
                  确认拦截旧面单
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {t && (
        <section className="pp-card pp-stack">
          <h3>
            {reasons[t.kind]} · {ticket[t.status]}
          </h3>
          <p>
            {t.id} · {t.issue} {t.piece} · 回复期限 {at(t.replyAt)}
          </p>
          <p>{t.reason}</p>
          {t.image && (
            <a className="pp-link" href={file("evidence-" + o.id + "/" + t.image)}>
              查看私密凭证
            </a>
          )}
          {t.notes.map((n: string, i: number) => (
            <p key={i}>{n}</p>
          ))}
          {t.address && <p>新收件信息 · {Object.values(t.address).join(" ")} · 相同模拟线路及运税</p>}
          {t.refund && (
            <p>
              退款 {t.refund} · {usd(t.amount)}，由店主到「积分与资金」审批并核对结果。
            </p>
          )}
          {["review", "resign"].includes(t.status) && (
            <>
              {["art", "cancel"].includes(t.kind) &&
                o.packs
                  .filter((p: any) => p.received_at || c.accepted[p.factory])
                  .map((p: any) => (
                    <div key={p.id} className="pp-row">
                      {p.factory} 厂 ·{" "}
                      {c.stop.includes(p.factory) ? (
                        "已停工"
                      ) : (
                        <button
                          disabled={needMemo}
                          className="pp-btn small"
                          onClick={() => send("stop", { factory: p.factory })}
                        >
                          登记停工回执
                        </button>
                      )}
                    </div>
                  ))}
              {t.kind === "replace" && (
                <div className="pp-grid">
                  <label className="pp-field">
                    责任方
                    <input value={party} onChange={(e) => setParty(e.target.value)} />
                  </label>
                  <label className="pp-field">
                    补做成本（美分）
                    <input
                      type="number"
                      min="1"
                      value={cost || ""}
                      onChange={(e) => setCost(+e.target.value)}
                    />
                  </label>
                </div>
              )}
              {["cancel", "refund"].includes(t.kind) && (
                <p>
                  拟退{" "}
                  {usd(
                    t.kind === "refund" && t.piece ? o.amounts.shares[t.piece] : o.total - o.money.refunded,
                  )}
                  ，以资金复核为准。
                </p>
              )}
              <div className="pp-row">
                {t.status === "review" && (
                  <button
                    className="pp-btn primary"
                    disabled={needMemo}
                    onClick={() =>
                      confirm("按上述依据批准本次申请？") &&
                      send("resolve", { decision: "approve", ticket: t.id, party, cost })
                    }
                  >
                    批准{reasons[t.kind]}
                  </button>
                )}
                <button
                  className="pp-btn danger"
                  disabled={needMemo}
                  onClick={() =>
                    confirm("确认原稿仍可执行并拒绝申请？") &&
                    send("resolve", { decision: "deny", ticket: t.id })
                  }
                >
                  拒绝并说明
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {!wh && o.job && (
        <section className="pp-card pp-stack">
          <div className={css.space}>
            <h3>
              校稿 · {proofDone}/{o.faces.length} 面
            </h3>
            <span className="pp-chip">{state[o.job.status]}</span>
          </div>
          {o.job.error && <p className="pp-error">{o.job.error}</p>}
          <p>
            核对图稿、实际尺寸、材质、方向、文字、出血、安全区和孔位。印刷文件包含出血，清样不显示辅助线。
          </p>
          <details open={o.stage === "review"}>
            <summary>查看签稿和工艺要求</summary>
            <div className={css.surface}>
              {o.faces.map((f: any) => {
                const r = o.proofs.find((p: any) => p.key === f.key);
                return (
                  <div className={css.face} key={f.key} data-checked={c.reviewed.includes(f.key)}>
                    <b>
                      {f.label} · {f.side}
                    </b>
                    <img src={r.thumb} alt={f.key} />
                    <p>
                      {f.sku.material} · v{f.sku.version} · {f.sku.width} × {f.sku.height} mm
                      <br />
                      {r.width} × {r.height} px · {f.sku.dpi} DPI
                      <br />
                      出血 {f.sku.bleed} mm · 安全区 {f.sku.safe} mm
                    </p>
                    <small>SHA-256 · {r.hash}</small>
                    {o.stage === "review" && (
                      <button
                        className="pp-btn small"
                        disabled={locked || c.reviewed.includes(f.key)}
                        onClick={() => send("inspect", { face: f.key, hash: r.hash, confirm: true })}
                      >
                        {c.reviewed.includes(f.key) ? "已核对" : "核对此面"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
          {o.stage === "review" && (
            <div className="pp-row">
              <button
                className="pp-btn primary"
                disabled={locked || proofDone !== o.faces.length || o.job.status !== "ready"}
                onClick={() => confirm("确认全部校稿、物料及模拟工厂，可按当前稿放行？") && send("release")}
              >
                放行生产
              </button>
              <button
                className="pp-btn small"
                disabled={locked || needMemo || !["ready", "failed"].includes(o.job.status)}
                onClick={() => send("retry")}
              >
                按原稿重新制版
              </button>
            </div>
          )}
          {o.packs.map((p: any) => (
            <div key={p.id} className="pp-stack" style={{ borderTop: "1px solid #999", paddingTop: 14 }}>
              <div className={css.space}>
                <strong>
                  {p.factory} 厂 · {o.items.filter((i: any) => i.factory === p.factory).length} 件
                </strong>
                <span>
                  {p.revoked
                    ? "已撤销"
                    : !p.expires_at
                      ? "待放行"
                      : c.accepted[p.factory]
                        ? "已接单"
                        : p.received_at
                          ? "已领取"
                          : "待领取"}
                </span>
              </div>
              <small>
                模拟包 · {p.digest}
                <br />
                到期 {at(p.expires_at)} · 领取 {at(p.received_at)}
              </small>
              {!locked && !p.revoked && ["released", "producing"].includes(o.stage) && (
                <div className="pp-row">
                  {Date.parse(p.expires_at) > Date.now() ? (
                    <a className="pp-link" href={file(p.id)}>
                      下载本厂演练包 ↓
                    </a>
                  ) : (
                    <button
                      className="pp-btn small"
                      disabled={needMemo}
                      onClick={() => send("renew", { factory: p.factory })}
                    >
                      重新授权 24 小时
                    </button>
                  )}
                  {!c.accepted[p.factory] && (
                    <button
                      className="pp-btn small"
                      disabled={needMemo}
                      onClick={() => send("accept", { factory: p.factory })}
                    >
                      登记模拟接单回执
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      <section className="pp-card pp-stack">
        <h3>
          逐件交接 · {c.received.length}/{o.items.length} 件已核
        </h3>
        {c.quarantine?.length > 0 && (
          <details>
            <summary>错件隔离记录 · 最近 {c.quarantine.length} 笔</summary>
            {c.quarantine.map((q: any) => (
              <p key={q.at}>
                {at(q.at)} · {q.piece} · {q.tag} ·{" "}
                {q.reason === "duplicate" ? "重复入库" : "件码或版本不匹配"} · 已隔离，未计入装箱
              </p>
            ))}
          </details>
        )}
        {o.items.map((i: any) => {
          const finished = c.finished?.includes(i.piece),
            sent = c.dispatched?.includes(i.piece),
            done = c.received.includes(i.piece);
          const next = sent ? "receive" : finished ? "dispatch" : "finish";
          const preview = o.proofs.find((r: any) => r.key === i.piece + ".front");
          return (
            <div className={css.space} key={i.piece} style={{ borderTop: "1px solid #aaa", paddingTop: 12 }}>
              <div className="pp-row" style={{ flex: 1, minWidth: 160 }}>
                {preview && <img className={css.swatch} src={preview.thumb} alt={i.name} />}
                <div style={{ flex: 1 }}>
                  <b>
                    {i.name} × 1 · {i.factory} 厂
                  </b>
                  <p className="pp-muted">
                    {i.material} · {i.weight} g ·{" "}
                    {done ? "已核对" : sent ? "已送仓" : finished ? "已完工" : "待完工"}
                  </p>
                  <small>{i.code}</small>
                </div>
              </div>
              {o.stage === "producing" && !done && (!wh || sent) && (
                <button
                  className="pp-btn small"
                  disabled={locked}
                  onClick={() => {
                    const code = sent
                      ? prompt("录入到仓件码，与实物逐件核对姓名、数量、版本及外观。")
                      : i.code;
                    if (code) void send(next, { code: code.trim(), piece: i.piece, confirm: true });
                  }}
                >
                  {sent ? "核件入仓" : finished ? "送仓" : "登记完工"}
                </button>
              )}
            </div>
          );
        })}
      </section>
      {o.stage === "packing" && (
        <section className="pp-card pp-stack">
          <h3>合箱质检</h3>
          <p>实测重量不得低于物料合计，最高 5 kg。单边最长 100 cm，三边合计不超过 160 cm。</p>
          <div className="pp-grid">
            {(["x", "y", "z", "weight"] as const).map((k, i) => (
              <label key={k} className="pp-field">
                {["长 cm", "宽 cm", "高 cm", "毛重 g"][i]}
                <input
                  type="number"
                  min={1}
                  value={size[k] || ""}
                  onChange={(e) => setSize({ ...size, [k]: +e.target.value })}
                />
              </label>
            ))}
          </div>
          <label className="pp-field">
            包材版本
            <input value={seal} onChange={(e) => setSeal(e.target.value)} />
          </label>
          <label className="pp-field">
            装箱照片
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setPhoto(e.target.files?.[0])}
            />
          </label>
          <button className="pp-btn" disabled={locked || !photo} onClick={qc}>
            {checked ? "重做质检" : "保存质检记录"}
          </button>
        </section>
      )}
      {checked && (
        <section className="pp-card pp-stack">
          <h3>发运与签收</h3>
          {!wh && (
            <p>
              {checked.seal} · {checked.x} × {checked.y} × {checked.z} cm · {checked.weight} g　
              <a className="pp-link" href={file("evidence-" + o.id + "/" + checked.image)}>
                装箱照 ↓
              </a>
            </p>
          )}
          {["packing", "labelled"].includes(o.stage) && (
            <>
              <button className="pp-link" onClick={showAddress} disabled={locked}>
                核对最新收件信息（记录访问）
              </button>
              {address && (
                <p className="pp-strip">
                  收件 v{address.addressVersion} ·{" "}
                  {Object.entries(address)
                    .filter(([k]) => k !== "addressVersion")
                    .map(([, v]) => v)
                    .join(" ")}
                </p>
              )}
            </>
          )}
          {o.stage === "packing" && (
            <>
              <div className="pp-grid">
                <label className="pp-field">
                  模拟承运商
                  <input value={carrier} onChange={(e) => setCarrier(e.target.value)} />
                </label>
                <label className="pp-field">
                  模拟运单号
                  <input value={number} onChange={(e) => setNumber(e.target.value)} />
                </label>
              </div>
              <button
                className="pp-btn primary"
                disabled={locked || address?.addressVersion !== o.addressVersion || !number.trim()}
                onClick={() =>
                  send("label", {
                    carrier,
                    tracking: number,
                    addressVersion: address.addressVersion,
                    confirm: true,
                  })
                }
              >
                确认收件与装箱清单，生成面单
              </button>
            </>
          )}
          {c.tracking && (
            <div className="pp-row">
              <strong>
                {c.carrier} · {c.tracking}
              </strong>
              {!wh && labelled && (
                <button
                  disabled={needMemo || locked}
                  className="pp-btn small"
                  onClick={() => send("pickup", label)}
                >
                  凭回执确认揽收
                </button>
              )}
              {!wh && o.stage === "shipped" && (
                <>
                  <button className="pp-btn small" disabled={needMemo} onClick={() => send("transit", label)}>
                    更新轨迹
                  </button>
                  <button
                    className="pp-btn small primary"
                    disabled={needMemo}
                    onClick={() => send("delivered", label)}
                  >
                    凭回执确认签收
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      )}
      {!wh && (
        <details className="pp-card">
          <summary>工单轨迹与处理依据（{o.history.length}）</summary>
          {o.history.map((e: any) => (
            <p key={e.id} className="pp-muted" style={{ marginBottom: 10 }}>
              {at(e.created_at)} · {e.actor} · <b>{e.event}</b> · {JSON.stringify(e.details)}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}

export default function CommerceAdmin() {
  const [o, setOrder] = useState<any>(),
    [data, setData] = useState<any>(),
    [busy, setBusy] = useState(false),
    [issue, setIssue] = useState("");
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [factory, setFactory] = useState(""),
    [held, setHeld] = useState(false);
  const load = async (key?: string) => {
    setIssue("");
    setBusy(true);
    try {
      if (key) setOrder(await api("commerce.adminOrder", { id: key }));
      else {
        setOrder(undefined);
        setData(await api("commerce.adminList"));
      }
    } catch (e) {
      setIssue(error(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load(new URLSearchParams(location.search).get("id") || undefined);
  }, []);
  useEffect(() => {
    if (!o?.job || !["working", "queued"].includes(o.job.status) || busy || issue) return;
    const timer = setTimeout(() => {
      void load(o.id);
    }, 2800);
    return () => clearTimeout(timer);
  }, [o, busy, issue]);
  const open = (key?: string) => {
    history.replaceState(null, "", "/admin/?area=orders" + (key ? "&id=" + encodeURIComponent(key) : ""));
    void load(key);
    window.scrollTo(0, 0);
  };
  const doIt: Action = async (action, p) => {
    if (busy) return;
    setBusy(true);
    setIssue("");
    try {
      await api("commerce.act", { ...p, action, id: o.id, run: o.run });
      await load(o.id);
    } catch (e) {
      setIssue(error(e));
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  };
  const rows: any[] = data?.list || [];
  const filtered = rows.filter(
    (r) =>
      (!filter || r.stage === filter) &&
      (!factory || r.packs?.some((p: any) => p.factory === factory)) &&
      (!held || r.hold || r.job === "failed" || r.money === "review" || r.service) &&
      [r.id, r.proof, r.pup, r.box, r.payment, r.due, r.owner]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase().trim()),
  );
  const packNames: string[] = [
    ...new Set<string>(rows.flatMap((r) => r.packs?.map((p: any) => p.factory) || [])),
  ];
  const batch = filtered.flatMap((r) => r.packs?.filter((p: any) => p.factory === factory) || []);
  const available = batch.filter((p) => !p.skip && Date.parse(p.expires_at) > Date.now());
  const skipped = batch.filter((p) => !available.includes(p));
  return (
    <div className="pp-stack">
      <div className={css.space}>
        <h2>{data?.role === "factory" ? "本厂领取" : "生产与履约"}</h2>
        <div className="pp-row">
          {(o || issue) && (
            <button className="pp-link" onClick={() => open()}>
              ← 工单列表
            </button>
          )}
          <button className="pp-btn small" disabled={busy} onClick={() => load(o?.id)}>
            刷新
          </button>
        </div>
      </div>
      {issue && (
        <p className="pp-error" role="alert">
          {issue}
        </p>
      )}
      {busy && <p role="status">正在核对工单…</p>}
      {o ? (
        <fieldset style={{ padding: 0, minWidth: 0, border: "none" }} disabled={busy}>
          <Production key={o.run} o={o} doIt={doIt} refresh={() => load(o.id)} />
        </fieldset>
      ) : data?.role === "factory" ? (
        <div className="pp-grid">
          {rows.map((p) => (
            <section key={p.id} className="pp-card pp-stack">
              <h3>{p.factory} 厂 · 演练工单</h3>
              <p>
                母单 {p.order_id} · 工单 {p.run}
              </p>
              <p>
                文件有效至 {at(p.expires_at)} · 领取 {at(p.received_at)}
              </p>
              <a className="pp-btn" href={file(p.id)}>
                下载本厂演练包 ↓
              </a>
              <small>领取不表示接单。再次下载不增加应产数量。禁止实际投产。</small>
            </section>
          ))}
          {rows.length === 0 && <p>暂无可领取的本厂工单。</p>}
        </div>
      ) : (
        data && (
          <>
            <div className="pp-grid">
              <input
                placeholder="订单、稿号、交易、负责人或预计交接日"
                aria-label="查找工单"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select value={filter} aria-label="生产阶段" onChange={(e) => setFilter(e.target.value)}>
                <option value="">所有阶段</option>
                {Object.entries(stage).map(([v, n]) => (
                  <option value={v} key={v}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
            <div className="pp-row">
              <label>
                <input type="checkbox" checked={held} onChange={(e) => setHeld(e.target.checked)} />
                仅看阻塞和服务申请
              </label>
              <span>{filtered.length} 笔</span>
              {packNames.length > 0 && (
                <select
                  aria-label="按厂筛选"
                  style={{ width: "auto" }}
                  value={factory}
                  onChange={(e) => setFactory(e.target.value)}
                >
                  <option value="">所有工厂</option>
                  {packNames.map((n) => (
                    <option key={n} value={n}>
                      {n} 厂
                    </option>
                  ))}
                </select>
              )}
            </div>
            {factory && (
              <div className="pp-strip pp-stack">
                <p>
                  {factory} 厂 · 可导出 {available.length} 单、{available.reduce((n, p) => n + p.count, 0)}{" "}
                  件，跳过 {skipped.length} 单。按厂分批，下载时再次核验权限。
                </p>
                {skipped.length > 0 && (
                  <details>
                    <summary>跳过明细</summary>
                    {skipped.map((p) => (
                      <p key={p.id}>
                        {p.order_id} · {p.skip || "已过期"}
                      </p>
                    ))}
                  </details>
                )}
                <div className="pp-row">
                  {Array.from({ length: Math.ceil(available.length / 3) }, (_, i) => (
                    <a
                      key={i}
                      className="pp-link"
                      href={file(
                        available
                          .slice(i * 3, i * 3 + 3)
                          .map((p) => p.id)
                          .join(","),
                      )}
                    >
                      演练包第 {i + 1} 批 ↓
                    </a>
                  ))}
                </div>
              </div>
            )}
            {!filtered.length && <p>此筛选下没有工单。</p>}
            <div className="pp-grid">
              {filtered.map((r) => (
                <section key={r.id} className="pp-card pp-stack">
                  <div className={css.space}>
                    <h3>
                      {r.pup} · {r.box}
                    </h3>
                    <span className="pp-chip">{stage[r.stage]}</span>
                  </div>
                  <p>
                    单号 {r.id}
                    <br />稿 v{r.revision} · {r.proof}
                  </p>
                  {r.money && (
                    <div className="pp-row">
                      <span>
                        {receipt[r.money]} · {usd(r.total)}
                      </span>
                      <span>{state[r.job] || "待制版"}</span>
                      <span>{ticket[r.service] || "无申请"}</span>
                    </div>
                  )}
                  <p className="pp-muted">
                    {r.owner || "未认领"} · 更新 {at(r.updated_at)}
                    <br />
                    预计交接 {at(r.due)}
                  </p>
                  {r.hold && <span className="pp-error">暂停放行</span>}
                  <button className="pp-btn small" onClick={() => open(r.id)}>
                    处理工单 →
                  </button>
                </section>
              ))}
            </div>
          </>
        )
      )}
    </div>
  );
}
