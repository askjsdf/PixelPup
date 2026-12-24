"use client";
import { useEffect, useState } from "react";
import { api } from "./client";
type Row = Record<string, any>;
const labels: Row = {
  orders: "订单与生产",
  funds: "积分与资金",
  create: "创作与配方",
  support: "客户请求",
  sku: "单品与供应",
  box: "礼盒与售价",
};
export function Dashboard({ go, owner }: { go: (s: string) => void; owner: boolean }) {
  const [v, set] = useState<Row>(),
    [q, query] = useState(""),
    [error, fail] = useState("");
  async function refresh() {
    try {
      fail("");
      set(await api("ops.overview", { query: q }));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const link = (a: Row) => (
    <button
      key={a.area + a.id}
      className="pp-strip"
      style={{ textAlign: "left" }}
      onClick={() =>
        a.area === "support"
          ? document.getElementById(a.id)?.scrollIntoView()
          : a.area === "orders"
            ? location.assign("/admin/?area=orders&id=" + a.id)
            : go(a.area)
      }
    >
      <b>
        {labels[a.area]} ↗　{a.reason || a.detail}
      </b>
      <br />
      {a.id}　{a.since_time && new Date(a.since_time).toLocaleString()}
    </button>
  );
  return (
    <div className="pp-stack" lang="zh">
      <form
        className="pp-row"
        onSubmit={(e) => {
          e.preventDefault();
          void refresh();
        }}
      >
        <input
          aria-label="搜索"
          style={{ flex: "1 0 200px" }}
          value={q}
          onChange={(e) => query(e.target.value)}
          placeholder="订单号、任务号、作品或支付编号"
        />
        <button className="pp-btn">查找 / 刷新</button>
      </form>
      {error && <p className="pp-error">{error}</p>}
      {v && (
        <>
          {!!q && <div className="pp-stack">{v.find.length ? v.find.map(link) : "未查到相关业务记录"}</div>}
          <div className="pp-grid">
            <section className="pp-card pp-stack">
              <h2>待处理 · {v.warnings.length}</h2>
              {v.warnings.length ? v.warnings.map(link) : <p>暂无阻塞，订单流程请进入订单与生产查看。</p>}
            </section>
            <section className="pp-card pp-stack">
              <h2>演练数据</h2>
              <p>
                累计已付礼盒 <b>{v.stats.paid}</b> 单，组盒草稿 <b>{v.stats.drafts}</b> 份。
              </p>
              <p>
                创作交付{" "}
                <b>
                  {v.stats.finished} / {v.stats.jobs}
                </b>{" "}
                个任务，不含配方测试。
              </p>
              <p>
                客服用时 <b>{v.stats.mins}</b> 分钟，超时请求 <b>{v.stats.due}</b> 条，投递失败{" "}
                <b>{v.stats.dead}</b> 条。
              </p>
              <small>本机演练库累计值。已付含售后订单，金额和退款以资金区核账为准。</small>
            </section>
          </div>
          {v.metrics && (
            <details className="pp-card">
              <summary>演练漏斗 · 仅顾客角色，剔除全退与拒付败诉</summary>
              <div className="pp-stack">
                <div className="pp-grid">
                  {[
                    ["有创作项目且成功充值", "converted", "creators"],
                    ["首充后 30 天内再次自费（仅已满 30 天）", "recurring", "mature"],
                    ["用过赠分后充值", "gift_next", "gift_used"],
                    ["取得下载权后发起过下载", "downloaded", "entitled"],
                    ["成功出图后用于组盒草稿", "added", "made"],
                  ].map(([title, num, den]) => {
                    const m = v.metrics.summary;
                    return (
                      <p key={num} className="pp-strip">
                        {title}
                        <br />
                        <b>
                          {m[num]} / {m[den]} 人　
                          {+m[den] ? ((100 * m[num]) / m[den]).toFixed(1) + "%" : "样本不足"}
                        </b>
                      </p>
                    );
                  })}
                </div>
                <p>
                  匿名页面访问 {v.metrics.summary.visits} 次　有效礼盒 {v.metrics.summary.net_boxes}{" "}
                  单　失败任务 {v.metrics.summary.failed} 个　退款成功 {v.metrics.summary.refunds} 笔
                </p>
                {v.metrics.skills.map((s: Row) => (
                  <p key={s.kind + s.version}>
                    {s.kind} v{s.version}　交付 {s.completed} / {s.n}　耗时中位数 {s.median ?? "—"} s　P95{" "}
                    {s.p95 ?? "—"} s
                  </p>
                ))}
                <small>
                  按当前本地记录累计。匿名访问只计页面打开次数，不推断访客身份。试作计入出图，下载记录到服务端发出文件为止，无法验证本机落盘。抹除或复制草稿会影响组盒指标。正式经营另建数据集。
                </small>
              </div>
            </details>
          )}
          {!!v.accessHelp?.length && <h2>无法登录的访客</h2>}
          {v.accessHelp?.map((item:Row) => <form key={item.id} className="pp-card pp-stack" onSubmit={async e=>{
            e.preventDefault();
            try {
              const reply = new FormData(e.currentTarget).get("reply");
              await api("ops.replyAccess",{id:item.id, reply});
              await refresh();
            } catch(e){fail((e as Error).message);}
          }}>
            <b>登录求助 · {item.id.slice(0,8)}</b>
            <p>{item.body}</p>
            <label className="pp-field">回复仅凭本次查询码查看。勿提供或索取验证码、账户信息及链接。
              <textarea name="reply" required minLength={5} maxLength={900}/>
            </label>
            <button className="pp-btn">回复并结案</button>
          </form>)}
          <h2>客户请求</h2>
          {!v.tickets.length && <p>暂无请求。</p>}
          {v.tickets.map((t: Row) => (
            <form
              key={t.id + t.updated_at}
              id={t.id}
              className="pp-card pp-stack"
              onSubmit={async (e) => {
                e.preventDefault();
                const d = Object.fromEntries(new FormData(e.currentTarget));
                try {
                  await api("ops.respond", {
                    ...d,
                    id: t.id,
                    revision: t.updated_at,
                    followup: d.followup ? new Date(String(d.followup)).toISOString() : null,
                  });
                  await refresh();
                } catch (e) {
                  alert((e as Error).message);
                }
              }}
            >
              <div className="pp-row">
                <b>
                  {t.category} · {t.status}
                </b>{" "}
                {t.id} <small>{new Date(t.created_at).toLocaleString()}</small>
              </div>
              <p>
                {t.body}　{t.ref}　共 {t.occurrences} 次报告
              </p>
              {v.threads?.[t.id]?.map((m: Row, i: number) => (
                <p key={i} className="pp-strip">
                  {m.author === "buyer" ? "顾客" : "客服"} · {new Date(m.created_at).toLocaleString()}　
                  {m.body}
                </p>
              ))}
              {!v.threads?.[t.id] && t.reply && <p className="pp-strip">{t.reply}</p>}
              {t.status !== "closed" && (
                <>
                  <p className="pp-muted">
                    {t.assignee ? "已认领 " + t.assignee : "待认领"}　{t.minutes} 分钟　
                    {t.followup ? "跟进 " + new Date(t.followup).toLocaleString() : ""}
                  </p>
                  <textarea
                    name="reply"
                    aria-label="答复"
                    placeholder="填写顾客可见的回复。关闭请求不会执行退款、删除数据或解除履约限制。"
                  />
                  <div className="pp-row">
                    <label>
                      处理状态
                      <select name="status">
                        <option value="open">跟进中</option>
                        <option value="waiting">等待回复</option>
                        <option value="closed">已解决</option>
                      </select>
                    </label>
                    <label>
                      跟进时间
                      <input type="datetime-local" name="followup" />
                    </label>
                    <label>
                      用时（分钟）
                      <input type="number" name="minutes" defaultValue={0} min={0} max={720} />
                    </label>
                    <button className="pp-btn">认领并保存</button>
                  </div>
                </>
              )}
            </form>
          ))}
          {owner && (
            <details className="pp-card">
              <summary>操作记录 · 最近 45 条</summary>
              {v.auditLog.map((a: Row) => (
                <p key={a.id} style={{ borderBottom: "1px solid #ccc", padding: "8px 0" }}>
                  <strong>{a.action}</strong>　{a.ref}
                  <br />
                  <small>
                    {new Date(a.created_at).toLocaleString()} · 操作人 {a.user_id || "系统"}
                  </small>
                </p>
              ))}
            </details>
          )}
        </>
      )}
    </div>
  );
}
const fieldNames: Row = {
  name: "名称",
  material: "材质",
  width: "宽 mm",
  height: "高 mm",
  dpi: "分辨率 DPI",
  safe: "安全边距 mm",
  bleed: "出血 mm",
  weight: "单重 g",
  qty: "每盒件数",
  refundWeight: "退款分摊权重",
  price: "售价（美分）",
  gift: "赠送积分",
};
export function CatalogPanel({ type }: { type: "sku" | "box" }) {
  const [c, set] = useState<Row>(),
    [choice, pick] = useState<Row>(),
    [error, fail] = useState(""),
    [impact, show] = useState<Row>();
  const sku = type === "sku",
    key = sku ? "key" : "tier",
    list = sku ? c?.skus : c?.boxes;
  const sel = (a: Row) => {
    pick(a);
    show(undefined);
    fail("");
  };
  useEffect(() => {
    api("catalog")
      .then(set)
      .catch((e) => fail(e.message));
  }, []);
  const update = (k: string, v: any) => {
    pick({ ...choice, [k]: v });
    show(undefined);
  };
  const old = list?.find((x: Row) => x[key] === choice?.[key]);
  async function submit() {
    if (!choice) return;
    try {
      fail("");
      if (!impact) {
        show(await api("ops.impact", { type, key: choice[key] }));
        return;
      }
      const item = { ...choice };
      if (choice.fresh && old) throw Error("编码已存在。");
      const changes = await api("catalog.update", {
        type,
        item,
        revision: c?.revision,
        confirm: true,
        reason: choice.reason,
      });
      set(changes);
      sel(changes[sku ? "skus" : "boxes"].find((x: Row) => x[key] === choice[key]));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  const pieces = (c?.skus || []).filter((s: Row) => choice?.items?.includes(s.key));
  return (
    <div className="pp-stack">
      <div className="pp-row">
        {list?.map((a: Row) => (
          <button
            key={a[key]}
            className={"pp-btn small " + (choice?.[key] === a[key] ? "primary" : "")}
            onClick={() => sel(a)}
          >
            {a.name} · {a.enabled ? "可用" : "已停"} v{a.version}
          </button>
        ))}
        <button
          className="pp-btn small"
          disabled={!list}
          onClick={() => sel({ ...list[0], name: "", [key]: "", enabled: false, fresh: true })}
        >
          + 新建
        </button>
      </div>
      <p>演练规格 · 第 {c?.revision} 版。变更影响新草稿及签稿复核。单品恢复后需逐盒重新上架。</p>
      {choice && (
        <form
          className="pp-card pp-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <h2>
            {choice.name || "新建"}　{choice.enabled ? "上架" : "停用"}
          </h2>
          <label>
            <input
              type="checkbox"
              checked={choice.enabled}
              onChange={(e) => update("enabled", e.target.checked)}
            />
            允许销售
          </label>
          <div className="pp-grid">
            <label>
              编码
              <input
                value={choice[key]}
                disabled={!choice.fresh}
                required
                onChange={(e) => update(key, e.target.value)}
              />
            </label>
            {Object.keys(fieldNames)
              .filter((k) => k in choice)
              .map((k) => {
                const numeric = !["name", "material"].includes(k);
                return (
                  <label key={k}>
                    {fieldNames[k]}
                    <input
                      type={numeric ? "number" : "text"}
                      required
                      value={choice[k]}
                      onChange={(e) => update(k, numeric ? Number(e.target.value) : e.target.value)}
                    />
                  </label>
                );
              })}
            {sku && (
              <>
                <label>
                  分厂
                  <select value={choice.factory} onChange={(e) => update("factory", e.target.value)}>
                    <option>A</option>
                    <option>B</option>
                  </select>
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={choice.faces.includes("back")}
                    onChange={(e) => update("faces", e.target.checked ? ["front", "back"] : ["front"])}
                  />
                  双面印刷
                </label>
              </>
            )}
          </div>
          {!sku && (
            <>
              <div className="pp-row">
                {c!.skus.map((s: Row) => (
                  <label key={s.key}>
                    <input
                      type="checkbox"
                      checked={choice.items.includes(s.key)}
                      onChange={(e) =>
                        update(
                          "items",
                          e.target.checked
                            ? [...choice.items, s.key]
                            : choice.items.filter((k: string) => k !== s.key),
                        )
                      }
                    />
                    {s.name} {s.enabled ? "" : "（停供）"}
                  </label>
                ))}
              </div>
              <div className="pp-strip">
                合箱 {pieces.reduce((n: number, s: Row) => n + s.qty, 0)} 件 · 净重{" "}
                {pieces.reduce((n: number, s: Row) => n + s.weight * s.qty, 0)} g · 未含包装
                <br />
                {["A", "B"].map((f) => (
                  <p key={f}>
                    {f} 厂　
                    {pieces
                      .filter((s: Row) => s.factory === f)
                      .map((s: Row) => s.name + " × " + s.qty)
                      .join("，")}
                  </p>
                ))}
              </div>
            </>
          )}
          <label>
            变更理由
            <input
              required
              maxLength={200}
              value={choice.reason || ""}
              onChange={(e) => update("reason", e.target.value)}
            />
          </label>
          {impact && (
            <div className="pp-strip">
              涉及 {impact.affected.join("、") || "新增配置"} · 草稿 {impact.drafts.length} · 未付{" "}
              {impact.orders.filter((o: Row) => !o.paid_at).length} · 已付{" "}
              {impact.orders.filter((o: Row) => o.paid_at).length}
              {Object.keys(choice)
                .filter((k) => !["reason", "fresh"].includes(k) && String(choice[k]) !== String(old?.[k]))
                .map((k) => (
                  <p key={k}>
                    {fieldNames[k] || k}　{String(old?.[k] ?? "空")} → {String(choice[k])}
                  </p>
                ))}
              <details>
                <summary>关联记录</summary>
                {[...impact.drafts, ...impact.orders].map((o) => (
                  <p key={o.id}>
                    {o.id} {o.stage}
                  </p>
                ))}
              </details>
            </div>
          )}
          <button className="pp-btn primary">{impact ? "确认发布本地版本" : "检查变更影响"}</button>
        </form>
      )}
      {error && <p className="pp-error">{error}</p>}
    </div>
  );
}
export function Publisher({ owner }: { owner: boolean }) {
  const [v, set] = useState<Row>(),
    [post, edit] = useState<Row>({ type: "gallery" }),
    [msg, show] = useState(""),
    [small, mobile] = useState(false);
  const refresh = () =>
    Promise.all([api("ops.content"), api("catalog")]).then(([data, c]) => {
      set({ ...data, boxes: c.boxes });
      return data;
    });
  useEffect(() => {
    refresh().catch((e) => show(e.message));
  }, []);
  const change = (k: string, val: any) => edit({ ...post, [k]: val });
  const save = async (mode: string) => {
    try {
      const result = await api("ops.post", { ...post, mode });
      const data = await refresh();
      const updated = data.list.find((x: Row) => x.id === result.id);
      edit({ ...updated.draft, id: result.id, type: updated.type });
      show(mode === "publish" ? "发布成功" : mode === "offline" ? "已撤下" : "新草稿已保存");
    } catch (e) {
      show((e as Error).message);
    }
  };
  const covers = ["designer", "gift-run", "happy", "portrait", "park", "box", "ball", "nap"];
  const entry = v?.list.find((x: Row) => x.id === post.id);
  return (
    <div className="pp-stack">
      <div className="pp-row">
        <button className="pp-btn small" onClick={() => edit({ type: "gallery" })}>
          ＋ 新稿
        </button>
        {v?.list.map((p: Row) => (
          <button
            className="pp-btn small"
            key={p.id}
            onClick={() => edit({ ...p.draft, id: p.id, type: p.type })}
          >
            {p.draft.title} · {p.state}
          </button>
        ))}
      </div>
      <div className="pp-grid">
        <div className="pp-card pp-stack">
          <label>
            版位
            <select
              disabled={!!post.id}
              onChange={(e) => edit({ ...post, grant: "", type: e.target.value })}
              value={post.type}
            >
              {["home", "gallery", "story", "help", "styles", "boxes"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            标题
            <input value={post.title || ""} onChange={(e) => change("title", e.target.value)} />
          </label>
          <label>
            正文
            <textarea rows={5} value={post.body || ""} onChange={(e) => change("body", e.target.value)} />
          </label>
          <label>
            封面
            <select
              value={post.grant || post.cover || ""}
              onChange={(e) => {
                const k = e.target.value;
                edit({ ...post, cover: covers.includes(k) ? k : "", grant: covers.includes(k) ? "" : k });
              }}
            >
              <option value="">纯文字</option>
              {covers.map((k) => (
                <option key={k}>{k}</option>
              ))}
              {post.type === "gallery" &&
                v?.grants.map((g: Row) => (
                  <option key={g.id} value={g.id}>
                    授权 {g.id.slice(0, 8)} · 至 {new Date(g.expiry).toLocaleDateString()}
                  </option>
                ))}
            </select>
          </label>
          <label>
            替代文字
            <input value={post.alt || ""} onChange={(e) => change("alt", e.target.value)} />
          </label>
          {!post.grant && (
            <label>
              标记
              <select value={post.source || "PixelPup"} onChange={(e) => change("source", e.target.value)}>
                <option>PixelPup</option>
                <option>AI sample</option>
              </select>
            </label>
          )}
          <label>
            关联礼盒
            <select value={post.tier || ""} onChange={(e) => change("tier", e.target.value)}>
              <option value="">无</option>
              {v?.boxes
                .filter((b: Row) => b.enabled)
                .map((b: Row) => (
                  <option key={b.tier} value={b.tier}>
                    {b.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            排序权重
            <input
              type="number"
              min={0}
              max={999}
              value={post.rank || 0}
              onChange={(e) => change("rank", +e.target.value)}
            />
          </label>
          <div className="pp-row">
            <button className="pp-btn" onClick={() => save("draft")}>
              保存草稿
            </button>
            {owner && (
              <button
                className="pp-btn primary"
                onClick={() => confirm("发布到本机页面？") && save("publish")}
              >
                确认发布
              </button>
            )}
            {owner && post.id && (
              <button className="pp-btn danger" onClick={() => save("offline")}>
                撤下
              </button>
            )}
          </div>
          {msg && <p role="status">{msg}</p>}
        </div>
        <div className="pp-stack">
          <button className="pp-link" onClick={() => mobile(!small)}>
            切换{small ? "桌面" : "手机"}宽度
          </button>
          <article className="pp-card pp-stack" style={{ maxWidth: small ? 340 : "100%" }}>
            {post.cover && (
              <img
                alt={post.alt || ""}
                style={{ maxHeight: 210, objectFit: "contain" }}
                src={"/captain/" + post.cover + ".webp"}
              />
            )}
            {post.grant && <img src={"/api/asset/?grant=" + post.grant} alt={post.alt || ""} />}
            <span>{post.grant ? "Community portrait" : post.source || "PixelPup"}</span>
            <h2>{post.title || "标题预览"}</h2>
            <p style={{ whiteSpace: "pre-line" }}>{post.body}</p>
          </article>
          {entry &&
            v?.history
              .filter((h: Row) => h.ref === entry.id)
              .map((h: Row) => (
                <button
                  key={h.id}
                  className="pp-link"
                  onClick={() => edit({ ...h.data, id: entry.id, revision: entry.draft.revision })}
                >
                  载入 v{h.data.revision} · {h.data.title}
                </button>
              ))}
        </div>
      </div>
    </div>
  );
}
