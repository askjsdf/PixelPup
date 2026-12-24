"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useState } from "react";
import { api } from "./client";

type Row = Record<string, any>;
type Execute = (action: string, payload: Row) => Promise<boolean>;
const name = (kind: string) => (kind === "portrait" ? "签名肖像套装" : "六枚聊天表情");
const stamp = (s: string) => new Date(s).toLocaleString("zh-CN");
const dollars = (v: number) => "$" + (v / 100).toFixed(2);
const status: Record<string, string> = {
  queued: "已排队",
  working: "绘制中",
  checking: "检查中",
  review: "人工核验",
  unknown: "渠道待核",
  failed: "已关闭",
  done: "完整交付",
};
const modes: Record<string, string> = { trial: "试作", paid: "付费", repair: "返修", edit: "文字重排" };
const card = { paddingTop: 12, borderTop: "1px dashed #777" };
const defLines = ["Heard it", "On my way", "Again!", "Who, me?", "Out of juice", "See you"];
const defActions = ["Listening", "Running", "Celebrating", "Side-eye", "Napping", "Waving"];

function Recipe({ v, execute, close }: { v: Row; execute: Execute; close: () => void }) {
  const [r, set] = useState<Row>({
    ...v.recipe,
    actions: v.recipe.actions || defActions,
    captions: v.recipe.captions || defLines,
  });
  return (
    <form
      className="pp-stack pp-card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await execute("draft", {
            ...r,
            kind: v.kind,
            actions: v.kind === "stickers" ? r.actions : null,
            captions: v.kind === "stickers" ? r.captions : null,
          })
        )
          close();
      }}
    >
      <h3>
        从 {name(v.kind)} v{v.version} 建立新版
      </h3>
      <label className="pp-field">
        顾客看到的名称
        <input required value={r.name} maxLength={42} onChange={(e) => set({ ...r, name: e.target.value })} />
      </label>
      <label className="pp-field">
        绘制要求 · 仅外部模型读取
        <textarea
          rows={3}
          required
          value={r.prompt}
          maxLength={860}
          onChange={(e) => set({ ...r, prompt: e.target.value })}
        />
      </label>
      {v.kind === "stickers" && (
        <details>
          <summary>六格动作和默认台词</summary>
          {r.actions.map((action: string, i: number) => (
            <div className="pp-grid" key={i}>
              <label>
                {i + 1} · 动作
                <input
                  value={action}
                  maxLength={110}
                  required
                  onChange={(e) =>
                    set({
                      ...r,
                      actions: r.actions.map((a: string, n: number) => (i === n ? e.target.value : a)),
                    })
                  }
                />
              </label>
              <label>
                台词
                <input
                  required
                  maxLength={16}
                  value={r.captions[i]}
                  onChange={(e) =>
                    set({
                      ...r,
                      captions: r.captions.map((a: string, n: number) => (i === n ? e.target.value : a)),
                    })
                  }
                />
              </label>
            </div>
          ))}
        </details>
      )}
      <div className="pp-grid">
        {[
          ["points", "整套积分", 500],
          ["cost", "外部单套成本（美分）", 50000],
          ["cap", "版本日预算（美分）", 1000000],
          ["sample", "最少样本量", 200],
          ["threshold", "暂停失败率（%）", 100],
          ["window", "统计窗口（小时）", 168],
        ].map(([k, title, max]) => (
          <label className="pp-field" key={k}>
            {title}
            <input
              type="number"
              required
              min={1}
              max={max}
              value={r[k]}
              onChange={(e) => set({ ...r, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <p className="pp-muted">
        交付规格沿用已接入模板。新报价 {r.points} 分，当前版本 {v.recipe.points}{" "}
        分。每套预留含一次补做的成本上限 {dollars(r.cost * 2)}。新版保存后等待审核，历史制作不变。
      </p>
      <div className="pp-row">
        <button className="pp-btn primary">保存为新版本</button>
        <button type="button" className="pp-btn" onClick={close}>
          取消
        </button>
      </div>
    </form>
  );
}

function Signoff({ v, execute, close }: { v: Row; execute: Execute; close: () => void }) {
  const [index, select] = useState(0),
    [scores, rate] = useState<Row[]>(
      Array.from({ length: 20 }, () => ({ score: 0, found: false, blocked: false })),
    );
  const [sample, show] = useState<Row | null>(null),
    [busy, work] = useState(false),
    [error, notice] = useState("");
  const [licensed, confirmRights] = useState(false),
    [reviewed, sign] = useState(false),
    [reason, explain] = useState(""),
    [audience, limit] = useState("");
  const current = scores[index],
    scored = scores.filter((s) => s.score > 0).length,
    matched = scores.filter((s) => s.found).length,
    mean = scores.reduce((a, s) => a + s.score, 0) / 20;
  function mark(d: Row) {
    rate(scores.map((s, n) => (index === n ? { ...s, ...d } : s)));
  }
  async function render() {
    work(true);
    notice("");
    try {
      const p = await api("creative.sample", { kind: v.kind, version: v.version, index, licensed });
      const candidate = Math.random() < 0.5 ? 0 : 1;
      show({ ...p, candidate, results: candidate === 1 ? p.results : [...p.results].reverse() });
    } catch (e) {
      notice((e as Error).message);
    } finally {
      work(false);
    }
  }
  const eligible =
    v.approved || (reviewed && mean >= 4 && matched >= 16 && scored === 20 && !scores.some((s) => s.blocked));
  return (
    <form
      className="pp-stack pp-card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          confirm("确认开放 " + v.recipe.name + " v" + v.version + " 给" + (audience || "全部账户") + "？") &&
          (await execute("publish", {
            kind: v.kind,
            version: v.version,
            reason,
            audience,
            confirmed: true,
            reviewed,
            scores,
          }))
        )
          close();
      }}
    >
      <h3>
        放行 {v.recipe.name} v{v.version} · {v.recipe.points} 积分
      </h3>
      {!v.approved && (
        <>
          <div className="pp-strip">
            测试样张只比较本地排版与文件完整性。真实生图需要另行验证动作、相似度与成本。将五只狗各四张的授权盲评结果录入下方。
          </div>
          <label>
            <input type="checkbox" checked={licensed} onChange={(e) => confirmRights(e.target.checked)} />
            品牌样本具备本地测试权限
          </label>
          <div className="pp-row">
            <button
              type="button"
              className="pp-btn small"
              disabled={busy || index === 0}
              onClick={() => {
                select(index - 1);
                show(null);
              }}
            >
              上一张
            </button>
            <strong>
              {["Captain", "Otto", "Onyx", "Dot", "Peach"][Math.floor(index / 4)]} · {index + 1}/20
            </strong>
            <button
              type="button"
              className="pp-btn small"
              disabled={busy || index === 19}
              onClick={() => {
                select(index + 1);
                show(null);
              }}
            >
              下一张
            </button>
            <button type="button" className="pp-btn small" disabled={busy || !licensed} onClick={render}>
              {busy ? "本地制作中…" : "生成 A/B 样张 · $0"}
            </button>
          </div>
          {error && <p className="pp-error">{error}</p>}
          {sample && (
            <div className="pp-stack">
              <div className="pp-row">
                <img width={105} src={"/gallery-art/" + sample.file} alt="授权参考" />
                两套排版用时 {sample.duration} ms
              </div>
              <div className="pp-grid">
                {sample.results.map((r: Row, i: number) => (
                  <div key={i}>
                    <b>
                      {i === 0 ? "A" : "B"} · 已验证 {r.verified} 个文件
                    </b>
                    <img src={r.src} alt="盲测样张" width={330} />
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="pp-row">
            <label>
              <input
                type="checkbox"
                checked={current.found}
                onChange={(e) => mark({ found: e.target.checked })}
              />
              能认出原犬
            </label>
            <label>
              <input
                type="checkbox"
                checked={current.blocked}
                onChange={(e) => mark({ blocked: e.target.checked })}
              />
              严重问题未解决
            </label>
            <label>
              审美分
              <select value={current.score} onChange={(e) => mark({ score: +e.target.value })}>
                <option value={0}>待评</option>
                {[1, 2, 3, 4, 5].map((i) => (
                  <option key={i}>{i}</option>
                ))}
              </select>
            </label>
            {sample && current.score > 0 && <span>候选版为 {sample.candidate === 0 ? "A" : "B"}</span>}
          </div>
          <p>
            已评 {scored}/20 · 认出 {matched}/20（至少 16） · 整批均分 {mean.toFixed(2)}/5（至少 4）
          </p>
          <label>
            <input type="checkbox" checked={reviewed} onChange={(e) => sign(e.target.checked)} />
            已检查脸纹方向、毛色耳形、动作、台词、透明边缘、隐私及完整性
          </label>
        </>
      )}
      <label className="pp-field">
        仅向指定邮箱开放，逗号分隔。留空为全部账户
        <input value={audience} onChange={(e) => limit(e.target.value)} />
      </label>
      <label className="pp-field">
        审核记录与样本批次
        <input maxLength={160} required value={reason} onChange={(e) => explain(e.target.value)} />
      </label>
      <div className="pp-row">
        <button className="pp-btn primary" disabled={!eligible}>
          确认发布范围
        </button>
        <button type="button" className="pp-btn" onClick={close}>
          关闭
        </button>
      </div>
    </form>
  );
}

function Task({ j, execute, owner }: { j: Row; execute: Execute; owner: boolean }) {
  const [reason, explain] = useState(""),
    [images, show] = useState<Row | null>(null),
    [error, notice] = useState("");
  async function proof() {
    try {
      show(await api("creative.proof", { id: j.id, reason }));
      notice("");
    } catch (e) {
      notice((e as Error).message);
    }
  }
  return (
    <details style={card}>
      <summary>
        {name(j.kind)} v{j.version} · {status[j.status]} · {j.id.slice(0, 8)} · {stamp(j.created_at)}
      </summary>
      <div className="pp-stack">
        <p>
          {j.id} · {modes[j.mode]} / {j.engine} / {j.style} · {j.points} 分 {j.state || "未占用"} · 估算{" "}
          {dollars(j.cost)} · 补做 {j.reruns} 次
        </p>
        {j.error && <p>{j.error}</p>}
        {j.steps?.map((s: Row) => (
          <p key={s.slot}>
            第 {s.slot + 1} 格 · {stamp(s.start)} → {s.end ? stamp(s.end) : "待确认"} · {s.ref || s.token}
          </p>
        ))}
        {j.details && (
          <details>
            <summary>已验 {j.details.length} 件</summary>
            {j.details.map((f: Row) => (
              <p key={f.name}>
                {f.name} · {f.width} × {f.height} · {f.digest.slice(0, 14)}
              </p>
            ))}
          </details>
        )}
        {["review", "unknown"].includes(j.status) && (
          <>
            <label>
              核查原因
              <input value={reason} maxLength={200} onChange={(e) => explain(e.target.value)} />
            </label>
            {j.status === "review" && (
              <button disabled={!reason.trim()} className="pp-btn small" onClick={proof}>
                留痕查看对照图
              </button>
            )}
            {images && (
              <>
                <div className="pp-grid">
                  <img src={images.original} alt="参考" />
                  <img src={images.preview} alt="交付预览" />
                </div>
                <p>{images.traits}</p>
              </>
            )}
            {error && <p className="pp-error">{error}</p>}
            {j.status === "unknown" && (
              <p className="pp-error">核实原请求，不可重新派发。受理后 30 分钟仍未核实将关闭任务。</p>
            )}
            <div className="pp-row">
              {images && (
                <button
                  disabled={!reason.trim()}
                  className="pp-btn primary"
                  onClick={() => execute("decide", { id: j.id, reason, accepted: true, confirmed: true })}
                >
                  确认身份、动作、整套文件合格
                </button>
              )}
              {owner && (
                <button
                  disabled={!reason.trim()}
                  className="pp-btn danger"
                  onClick={() => {
                    if (confirm("确认无法交付？"))
                      void execute("decide", { id: j.id, reason, accepted: false, confirmed: true });
                  }}
                >
                  关闭并释放预留
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </details>
  );
}

export default function CreativeAdmin() {
  const [info, state] = useState<Row | null>(null),
    [error, notice] = useState(""),
    [busy, work] = useState(false),
    [tab, select] = useState(0);
  const [draft, edit] = useState<Row | null>(null),
    [candidate, review] = useState<Row | null>(null),
    [filter, query] = useState("");
  const load = useCallback(async () => {
    try {
      state(await api("creative.admin"));
    } catch (e) {
      notice((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const execute: Execute = async (op, payload) => {
    notice("");
    work(true);
    try {
      await api("creative." + op, payload);
      await load();
      return true;
    } catch (e) {
      notice((e as Error).message);
      return false;
    } finally {
      work(false);
    }
  };
  function toggle(s: Row, action: string) {
    const reason = prompt(
      action === "resume"
        ? "确认已复测失败样本和剩余额度，请记录结果"
        : action === "rollback"
          ? "回退至 v" + s.previous + " 的原因"
          : "暂停新任务的原因",
    );
    if (reason)
      void execute(action, { kind: s.kind, reason, confirmed: true, retested: action === "resume" });
  }
  if (!info) return <p>{error || "正在读取创作配置…"}</p>;
  const matches = info.jobs.filter((j: Row) =>
    [j.id, j.kind, j.version, j.state, j.status, j.mode, j.error, status[j.status]]
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  return (
    <fieldset className="pp-stack" disabled={busy}>
      <div className="pp-row">
        {["配方与发布", "任务与返修", "成本与质量"].map((s, n) => (
          <button
            className={"pp-btn small" + (tab === n ? " primary" : "")}
            key={s}
            onClick={() => select(n)}
          >
            {s}
          </button>
        ))}
        <button className="pp-btn small" onClick={() => void load()}>
          刷新
        </button>
      </div>
      {error && (
        <p className="pp-error" role="alert">
          {error}
        </p>
      )}
      {tab === 0 && (
        <>
          {draft && (
            <Recipe key={draft.kind + draft.version} v={draft} execute={execute} close={() => edit(null)} />
          )}
          {candidate && (
            <Signoff
              key={candidate.kind + candidate.version}
              v={candidate}
              execute={execute}
              close={() => review(null)}
            />
          )}
          <div className="pp-grid">
            {info.skills.map((s: Row) => (
              <section className="pp-card pp-stack" key={s.kind}>
                <div className="pp-row">
                  <h3>{name(s.kind)}</h3>
                  <span className="pp-chip">{s.paused ? "暂停" : "全量 v" + s.active}</span>
                </div>
                {s.candidate && (
                  <p>
                    灰度 v{s.candidate} · {s.audience.length} 个指定账户
                  </p>
                )}
                <p className="pp-muted">
                  {s.kind === "portrait" ? "三张数字图 + 私有印制母版" : "六组透明图 + 总览，仅限数字下载"} ·{" "}
                  {s.reason || "初始配置"}
                </p>
                {info.owner && (
                  <div className="pp-row">
                    <button className="pp-btn small" onClick={() => toggle(s, s.paused ? "resume" : "pause")}>
                      {s.paused ? "复测后恢复" : "暂停"}
                    </button>
                    {s.previous && (
                      <button className="pp-btn small" onClick={() => toggle(s, "rollback")}>
                        回退至 v{s.previous}
                      </button>
                    )}
                  </div>
                )}
                {info.versions
                  .filter((v: Row) => v.kind === s.kind)
                  .map((v: Row) => (
                    <div className="pp-stack" key={v.version} style={card}>
                      <strong>
                        v{v.version} · {v.recipe.name} · {v.recipe.points} 分
                      </strong>
                      <p className="pp-muted">
                        {v.author} · {v.approved ? "已核准" : "待审核"} · 日预算 {dollars(v.recipe.cap)}
                        <br />
                        {v.recipe.prompt}
                      </p>
                      <div className="pp-row">
                        <button
                          className="pp-btn small"
                          onClick={() => {
                            edit(v);
                            review(null);
                          }}
                        >
                          复制为新版
                        </button>
                        {info.owner && (v.version !== s.active || s.candidate) && (
                          <button
                            className="pp-btn small"
                            onClick={() => {
                              review(v);
                              edit(null);
                            }}
                          >
                            试跑与发布
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </section>
            ))}
          </div>
        </>
      )}
      {tab === 1 && (
        <>
          <section className="pp-card pp-stack">
            <h3>待处理返修 · {info.issues.length}</h3>
            {info.issues.map((i: Row) => (
              <form
                key={i.id}
                className="pp-stack"
                style={card}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  if (confirm("确认提交处理意见？"))
                    await execute("resolve", {
                      id: i.job_id,
                      issue: i.id,
                      resolution: form.get("resolution"),
                      reason: form.get("reason"),
                      confirmed: true,
                    });
                }}
              >
                <p>
                  {i.job_id} · {i.problem}
                </p>
                <select name="resolution" aria-label="处理方式">
                  <option value="reply">回复顾客</option>
                  <option value="repair">沿用母版重新排版</option>
                  {info.owner && <option value="reverse">无法交付，核对并退分</option>}
                </select>
                <input required name="reason" maxLength={200} placeholder="给顾客的说明" />
                <button className="pp-btn small">确认处理</button>
              </form>
            ))}
          </section>
          <section className="pp-card pp-stack">
            <h3>最近 150 项制作</h3>
            <input
              value={filter}
              onChange={(e) => query(e.target.value)}
              placeholder="任务编号、状态、版本、积分处理或错误"
            />
            {matches.map((j: Row) => (
              <Task key={j.id} j={j} execute={execute} owner={info.owner} />
            ))}
          </section>
        </>
      )}
      {tab === 2 && (
        <section className="pp-card pp-stack">
          <h3>近 30 天 · 制作质量与预计费用</h3>
          <p className="pp-muted">
            本地排版无外部成本。模型成本按版本的单套上限和已派发格数估计，包含失败项。供应商账单另行核对。
          </p>
          {!info.metrics.length && <p>暂无制作任务。</p>}
          {info.metrics.map((m: Row) => (
            <div key={[m.kind, m.version, m.mode, m.engine].join()} style={card}>
              <strong>
                {name(m.kind)} v{m.version} · {modes[m.mode]} · {m.engine}
              </strong>
              <p>
                提交 {m.total} · 成功 {m.delivered} · 失败 {m.failures} · 补做 {m.repairs} · 待核 {m.to_check}
              </p>
              <p>
                耗费 {dollars(+m.cost)} · 含在途预留 {dollars(+m.committed)} ·{" "}
                {+m.delivered ? "每套 " + dollars(m.cost / m.delivered) : "尚无完整交付"}
              </p>
              <p>
                平均 {(+m.average).toFixed(1)} 秒 · P95 {(+m.p95).toFixed(1)} 秒
              </p>
            </div>
          ))}
        </section>
      )}
    </fieldset>
  );
}
