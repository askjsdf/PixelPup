"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "./client";
import { brief, errorText, usd, when } from "./MoneyBits";

type Act = (op: string, body?: Record<string, unknown>) => Promise<boolean>;
type Row = Record<string, any>;
type Panel = {
  controls: Row;
  payments: Row[];
  moves: Row[];
  batches: Row[];
  receipts: Row[];
  refunds: Row[];
  issues: Row[];
  statements: Row[];
  actions: Row[];
};
const border = { borderTop: "1px solid var(--pp-border)", paddingTop: 14 };
const labels = ["审查与退款", "收款与争议", "积分账本", "结算日报", "通道与记录"];
const source: Record<string, string> = { box: "礼盒", credits: "充值", manual: "手工更正" };
const state: Record<string, string> = {
  open: "待支付",
  pending: "通道确认中",
  paid: "已收款",
  closed: "已关闭",
  requested: "待审核",
  refunded: "已全退",
  partial: "已部分退款",
  declined: "已驳回",
  review: "待核对",
  failed: "退款失败",
  succeeded: "已退款",
  accepted: "已确认",
  duplicate: "多收款",
  won: "胜诉",
  lost: "败诉",
};
function List({ title, items, render }: { title: string; items: Row[]; render: (r: Row) => ReactNode }) {
  return (
    <section className="pp-card pp-stack">
      <div className="pp-row" style={{ justifyContent: "space-between" }}>
        <h3>{title}</h3>
        <span className="pp-chip">{items.length}</span>
      </div>
      {!items.length ? (
        <p className="pp-muted">暂无记录</p>
      ) : (
        items.map((r, i) => (
          <div className="pp-stack" key={r.id || r.serial || i} style={border}>
            {render(r)}
          </div>
        ))
      )}
    </section>
  );
}
function Faults({
  attempt,
  act,
  pending = false,
  charge = false,
}: {
  attempt: string;
  act: Act;
  pending?: boolean;
  charge?: boolean;
}) {
  return (
    <div className="pp-row">
      {Object.entries({
        query: "查询通道",
        replay: "重复通知",
        ...(pending
          ? { resolve: "确认成功", fail: "确认失败" }
          : charge
            ? { stale: "乱序失败", duplicate: "模拟二次扣款" }
            : {}),
      }).map(([fault, label]) => (
        <button
          key={fault}
          className="pp-btn small"
          type="button"
          onClick={() => act("fault", { id: attempt, fault })}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Refund({ r, act }: { r: Row; act: Act }) {
  const key = r.id;
  return (
    <>
      <div className="pp-row">
        <b>
          {source[r.kind]} · {usd(r.amount, r.currency)}
        </b>
        <span className="pp-chip">{state[r.state]}</span>
      </div>
      <p className="pp-muted">
        {when(r.created_at)}
        <br />
        退款单 {key}
        <br />
        原收款 {r.receipt_id}
        <br />
        支付单 {r.payment_id}
      </p>
      <p>申请原因　{r.reason}</p>
      {!!r.memo && (
        <p>
          审核记录　{r.memo} · {r.actor}
        </p>
      )}
      {r.state === "requested" && (
        <form
          className="pp-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget),
              result = f.get("result");
            void act("decide", {
              id: key,
              memo: f.get("memo"),
              outcome: result,
              reject: result === "reject",
              revoke: Number(f.get("revoke") ?? r.frozen),
            });
          }}
        >
          <p>
            来源批次已用 {r.spent || 0}，预留 {r.reserved || 0}，冻结 {r.frozen}
            。全退礼盒仅撤本盒剩余赠分。异常多收款不撤原权益。
          </p>
          {r.kind === "credits" && !!r.frozen && (
            <label className="pp-field">
              确认撤回积分数
              <input
                name="revoke"
                type="number"
                min={0}
                max={r.frozen}
                required
                step={1}
                defaultValue={r.frozen}
              />
            </label>
          )}
          <label className="pp-field">
            审核意见与凭据
            <textarea required maxLength={300} name="memo" />
          </label>
          <label className="pp-field">
            结论与模拟结果
            <select name="result" required defaultValue="">
              <option disabled value="">
                选择处理方式
              </option>
              <option value="success">批准并模拟原路退回</option>
              <option value="pending">批准后通道确认中</option>
              <option value="decline">批准后通道明确失败</option>
              <option value="reject">驳回申请</option>
            </select>
          </label>
          <button className="pp-btn small">提交审核</button>
        </form>
      )}
      {r.state === "pending" && <Faults attempt={key} act={act} pending />}
    </>
  );
}

function Receipt({ r, act }: { r: Row; act: Act }) {
  const requestKey = useRef("");
  return (
    <>
      <div className="pp-row">
        <strong>
          {usd(r.amount, r.currency)} · {state[r.decision]}
        </strong>
        {r.dispute !== "none" && (
          <span className="pp-chip">{r.dispute === "open" ? "争议举证中" : state[r.dispute]}</span>
        )}
      </div>
      <p className="pp-muted">
        {when(r.paid_at)}
        <br />
        交易 {r.id}
        <br />
        支付单 {r.payment_id}
      </p>
      <p>
        已退 {usd(r.refunded || 0, r.currency)} · 在途 {usd(r.in_flight || 0, r.currency)} · 尚余{" "}
        {usd(r.amount - r.refunded - r.in_flight, r.currency)}
      </p>
      {r.decision !== "accepted" && !r.refunded && !r.in_flight && (
        <button
          className="pp-btn small"
          onClick={() => {
            requestKey.current ||= crypto.randomUUID();
            void act("returnExtra", { id: r.id, key: requestKey.current });
          }}
        >
          单独退回这笔异常收款
        </button>
      )}
      {["none", "open"].includes(r.dispute) && r.refunded < r.amount && !r.in_flight && (
        <details>
          <summary>{r.dispute === "open" ? "处理争议" : "模拟拒付争议"}</summary>
          <form
            className="pp-stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void act("dispute", { id: r.id, decision: f.get("result"), memo: f.get("memo") });
            }}
          >
            <label className="pp-field">
              原因、举证记录与截止时间
              <textarea name="memo" maxLength={300} required />
            </label>
            <label className="pp-field">
              争议处理
              <select name="result" required>
                {r.dispute === "none" ? (
                  <option value="open">立案并暂停该笔退款</option>
                ) : (
                  <>
                    <option value="won">胜诉并解冻</option>
                    <option value="lost">败诉并核对该批权益</option>
                  </>
                )}
              </select>
            </label>
            <button className="pp-btn small">确认</button>
          </form>
        </details>
      )}
    </>
  );
}

function Batch({ r, act }: { r: Row; act: Act }) {
  const [delta, change] = useState(""),
    requestKey = useRef("");
  return (
    <>
      <b>
        {source[r.source]} · {r.email} {r.blocked && " · 已冻结"}
      </b>
      <p className="pp-muted">
        {when(r.created_at)}
        <br />
        {r.id}
      </p>
      <p>
        发行 {r.issued} · 可用 {r.available} · 预留 {r.reserved} · 冻结 {r.frozen} · 已用 {r.spent} · 撤回{" "}
        {r.withdrawn}
      </p>
      <details>
        <summary>新增更正分录</summary>
        <form
          className="pp-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form);
            requestKey.current ||= crypto.randomUUID();
            const saved = await act("adjust", {
              id: r.id,
              delta: Number(delta),
              credential: f.get("credential"),
              memo: f.get("memo"),
              key: requestKey.current,
            });
            if (saved) {
              requestKey.current = "";
              form.reset();
              change("");
            }
          }}
        >
          <label className="pp-field">
            差额（正数另发，负数只从本批扣减）
            <input
              required
              type="number"
              min={-Math.min(r.available, 1000)}
              step="1"
              max={1000}
              value={delta}
              onChange={(e) => change(e.target.value)}
            />
          </label>
          <p className="pp-muted">
            调整后本批可用 {r.available + Math.min(0, Number(delta))}，新增 {Math.max(0, Number(delta))} 分。
          </p>
          <label className="pp-field">
            原因及关联证据
            <textarea required name="memo" minLength={4} maxLength={300} />
          </label>
          <label className="pp-field">
            再次验证本机员工密钥
            <input name="credential" type="password" autoComplete="off" required />
          </label>
          <label>
            <input type="checkbox" required /> 已核对账户、差额和凭据
          </label>
          <button className="pp-btn small danger" disabled={!Number(delta)}>
            确认更正
          </button>
        </form>
      </details>
    </>
  );
}

function Report({ row }: { row: Row }) {
  const r = row.report;
  return (
    <>
      <b>
        {row.day} UTC · {r.count} 笔 ·{" "}
        {r.variant === "short" ? "模拟少结" : r.variant === "missing" ? "模拟缺单" : "常规"}
      </b>
      <p className="pp-muted">{row.id} · pixelpup-local · USD</p>
      <p>
        渠道收款 {usd(r.captured)} · 退款 {usd(r.refunded)} · 拒付净扣 {usd(r.loss || 0)} · 手续费{" "}
        {usd(r.fee)}
      </p>
      <p>
        预计结算 {usd(r.expected)} · 实收结算 {usd(r.paid)} · 差额 {usd(r.difference)}
      </p>
      {r.daily && (
        <p>
          站内礼盒收款 {usd(r.daily.boxes)} · 充值收款 {usd(r.daily.credits)} · 其中异常收款{" "}
          {usd(r.daily.other)}
        </p>
      )}
      {r.ledger?.map((l: Row) => (
        <p className="pp-muted" key={l.source}>
          {source[l.source]}积分　发行 {l.issued} · 消耗 {l.used} · 退分 {l.returned} · 撤回 {l.withdrawn}
        </p>
      ))}
      {!!r.gaps.length && (
        <details>
          <summary>逐笔差异 {r.gaps.length}</summary>
          {r.gaps.map((g: string) => (
            <div key={g}>{g}</div>
          ))}
        </details>
      )}
    </>
  );
}
export default function MoneyAdmin() {
  const [screen, select] = useState(0),
    [data, setData] = useState<Panel>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const search = useRef(""),
    lock = useRef(false),
    panel = useRef<HTMLDivElement>(null);
  const act: Act = async (op, body = {}) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (op !== "admin") {
        const result = await api("money." + op, body);
        setNotice(
          op === "audit"
            ? "积分核对完成，发现 " + result.mismatches + " 处差异。"
            : op === "returnExtra"
              ? "已提交异常退款，前往审查与退款复核。"
              : "已记录本次模拟操作。",
        );
      }
      const response = await api<Panel>("money.admin", { search: search.current });
      setData(response);
      return true;
    } catch (e) {
      setError(errorText(e));
      panel.current?.scrollIntoView({ block: "start" });
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  useEffect(() => {
    void act("admin");
  }, []);
  const find = (query: string) => {
    search.current = query;
    void act("admin");
  };
  const empty = !data;
  return (
    <div lang="zh-CN" className="pp-stack" ref={panel}>
      <div className="pp-row" style={{ justifyContent: "space-between" }}>
        <h2>收款与积分</h2>
        <span className="pp-chip">模拟支付 · 不收真钱 · USD</span>
        <button className="pp-btn small" disabled={busy} onClick={() => act("admin")}>
          刷新
        </button>
      </div>
      {error && (
        <p className="pp-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="pp-strip" role="status">
          {notice}
        </p>
      )}
      {empty && busy && <p>正在读取独立账本…</p>}
      {data && (
        <fieldset className="pp-stack" style={{ minWidth: 0 }} disabled={busy}>
          <div className="pp-row">
            {labels.map((label, i) => (
              <button
                className={"pp-btn small" + (screen === i ? " primary" : "")}
                aria-pressed={screen === i}
                key={i}
                onClick={() => {
                  select(i);
                  setError("");
                  setNotice("");
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {(screen === 1 || screen === 2) && (
            <form
              className="pp-row"
              onSubmit={(e) => {
                e.preventDefault();
                find(String(new FormData(e.currentTarget).get("query")).trim());
              }}
            >
              <label className="pp-field" style={{ flex: "1 1 240px" }}>
                检索支付单与积分流水
                <input
                  name="query"
                  type="search"
                  defaultValue={search.current}
                  placeholder="邮箱、账户、单号、任务或批次"
                />
              </label>
              <button className="pp-btn small" style={{ alignSelf: "end" }}>
                检索
              </button>
            </form>
          )}
          {screen === 0 && (
            <div className="pp-grid">
              <List
                title="退款审批 · 待处理优先"
                items={data.refunds}
                render={(r) => <Refund act={act} r={r} />}
              />
              <List
                title="异常与积分申诉"
                items={data.issues}
                render={(r) => (
                  <>
                    <b>{r.summary}</b>
                    <p className="pp-muted">
                      {when(r.created_at)} · {r.id}
                      <br />
                      {r.payment_id}
                    </p>
                    {r.closed_at ? (
                      <p>
                        已结案 · {r.resolution} · {when(r.closed_at)}
                      </p>
                    ) : (
                      <form
                        className="pp-stack"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void act("resolve", { id: r.id, memo: new FormData(e.currentTarget).get("memo") });
                        }}
                      >
                        <label className="pp-field">
                          复核结论与处理依据
                          <textarea name="memo" required maxLength={300} />
                        </label>
                        <button className="pp-btn small">登记结案</button>
                      </form>
                    )}
                  </>
                )}
              />
            </div>
          )}
          {screen === 1 && (
            <div className="pp-grid">
              <List
                title="支付单与模拟场景"
                items={data.payments}
                render={(r) => (
                  <>
                    <div className="pp-row">
                      <b>
                        {source[r.kind]} · {usd(r.amount)}
                      </b>
                      <span className="pp-chip">{state[r.status]}</span>
                    </div>
                    <p>{r.email}</p>
                    <p className="pp-muted">
                      {when(r.created_at)}
                      <br />
                      支付单 {r.id}
                      <br />
                      业务单 {r.ref}
                      {r.attempt && (
                        <>
                          <br />
                          最近尝试 {r.attempt}
                        </>
                      )}
                    </p>
                    {r.attempt && (
                      <Faults
                        attempt={r.attempt}
                        act={act}
                        pending={r.status === "pending"}
                        charge={!!r.accepted}
                      />
                    )}
                  </>
                )}
              />
              <List
                title="通道实收与拒付"
                items={data.receipts}
                render={(r) => <Receipt act={act} r={r} />}
              />
            </div>
          )}
          {screen === 2 && (
            <>
              <div>
                <button className="pp-btn small" onClick={() => act("audit")}>
                  按分录重算所有批次
                </button>
              </div>
              <div className="pp-grid">
                <List title="积分来源与更正" items={data.batches} render={(r) => <Batch r={r} act={act} />} />
                <List
                  title="分录明细"
                  items={data.moves}
                  render={(m) => (
                    <>
                      <b>
                        {m.email} · {m.action} · {m.points} 分
                      </b>
                      <p>
                        {m.from_bucket} → {m.to_bucket} · 可用余额 {m.balance_after}
                      </p>
                      <p className="pp-muted">
                        {when(m.created_at)} · {source[m.source]}
                        <br />
                        批次 {m.batch_id}
                        <br />
                        凭证 {m.reference}
                      </p>
                    </>
                  )}
                />
              </div>
            </>
          )}
          {screen === 3 && (
            <>
              <form
                className="pp-card pp-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void act("statement", { day: f.get("day"), variant: f.get("variant") });
                }}
              >
                <label className="pp-field">
                  交易日期（UTC）
                  <input
                    name="day"
                    type="date"
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </label>
                <label className="pp-field">
                  模拟结算
                  <select name="variant">
                    <option value="regular">常规账单</option>
                    <option value="short">少结 $0.95</option>
                    <option value="missing">缺一笔</option>
                  </select>
                </label>
                <button className="pp-btn small" style={{ alignSelf: "end" }}>
                  导入并核对
                </button>
              </form>
              <List
                title="模拟通道日报 · 不计真实营业额"
                items={data.statements}
                render={(r) => <Report row={r} />}
              />
            </>
          )}
          {screen === 4 && (
            <div className="pp-grid">
              <section className="pp-card pp-stack">
                <h3>通道开关</h3>
                <p>
                  仅支持本机模拟通道。暂停新支付不会中断原单查询、在途收款、退款或下载。创作能力全部暂停时，自动拦截充值。
                </p>
                {["credits", "box"].map((kind) => (
                  <div className="pp-row" style={border} key={kind}>
                    <b>
                      {source[kind]} · {data.controls[kind] ? "已开启" : "已暂停"}
                    </b>
                    <button
                      className="pp-btn small"
                      onClick={() => act("control", { kind, enabled: !data.controls[kind] })}
                    >
                      {data.controls[kind] ? "暂停" : "开启"}新支付
                    </button>
                  </div>
                ))}
                <p className="pp-muted">变更时间 {when(data.controls.changed_at)}</p>
              </section>
              <List
                title="最新操作"
                items={data.actions}
                render={(a) => (
                  <>
                    <b>
                      {a.action} · {brief(a.actor)}
                    </b>
                    <p>{a.reason}</p>
                    <p className="pp-muted">
                      {when(a.created_at)}
                      <br />
                      {a.object_id}
                    </p>
                  </>
                )}
              />
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}
