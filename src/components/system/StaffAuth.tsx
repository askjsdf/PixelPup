"use client";
import { useEffect, useState } from "react";
import { api } from "./client";

type Staff = { id: string; email: string; role: string };
export type StaffSession = { user: Staff; freshUntil: string };
const jobs: Record<string, string> = {
  owner: "店主",
  operator: "运营",
  creator: "创作",
  factory: "A 厂",
  factoryb: "B 厂",
  warehouse: "仓库",
};

export function StaffAuth({
  user,
  onSigned,
  cancel,
}: {
  user?: Staff;
  onSigned: (s: StaffSession) => void;
  cancel?: () => void;
}) {
  const [name, select] = useState("owner");
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  useEffect(() => {
    const choice = new URLSearchParams(location.search).get("staff");
    if (choice && Object.hasOwn(jobs, choice)) select(choice);
  }, []);
  return (
    <form
      className="pp-card pp-stack"
      style={{ maxWidth: 560 }}
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        const data = new FormData(form);
        lock(true);
        fail("");
        try {
          const s = await api<StaffSession>(user ? "staff.renew" : "staff.login", {
            email: user?.email || name + "@pixelpup.test",
            password: data.get("password"),
            code: data.get("code"),
          });
          form.reset();
          onSigned(s);
        } catch (err) {
          fail((err as Error).message);
        } finally {
          lock(false);
        }
      }}
    >
      <span className="pp-label">Team access · Local rehearsal</span>
      <h2>{user ? "重新验证员工身份" : "员工登录"}</h2>
      {user ? (
        <p>{user.email} · 验证成功后，请重新确认原操作。</p>
      ) : (
        <>
          <p>
            首次使用请双击「打开PixelPup后台.command」，领取个人密码，并将密钥添加到身份验证器。买家账户保持登录。
          </p>
          <label className="pp-field">
            演练账号
            <select value={name} onChange={(e) => select(e.target.value)}>
              {Object.entries(jobs).map(([key, role]) => (
                <option key={key} value={key}>
                  {role} · {key}@pixelpup.test
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <input type="hidden" autoComplete="username" value={user?.email || name + "@pixelpup.test"} />
      <label className="pp-field">
        个人密码
        <input name="password" type="password" autoComplete="current-password" required maxLength={128} />
      </label>
      <label className="pp-field">
        验证器中的六位动态码
        <input
          name="code"
          inputMode="numeric"
          pattern="[0-9]{6}"
          autoComplete="one-time-code"
          required
          maxLength={6}
        />
      </label>
      <p className="pp-muted">
        动态码每 30 秒更新，同一个码只能使用一次。调账、导出等操作需在验证后 10 分钟内确认。
      </p>
      {error && (
        <p className="pp-error" role="alert">
          {error}
        </p>
      )}
      <div className="pp-row">
        <button className="pp-btn primary" disabled={busy}>
          {busy ? "正在验证…" : user ? "验证身份" : "进入后台 →"}
        </button>
        {cancel && (
          <button className="pp-btn" type="button" disabled={busy} onClick={cancel}>
            取消
          </button>
        )}
      </div>
    </form>
  );
}

type Member = { email: string; role: string; enabled: boolean; enrolled: boolean };
export function StaffRoster() {
  const [members, setMembers] = useState<Member[]>([]);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  async function change(member?: Member) {
    if (
      member &&
      !confirm((member.enabled ? "立即停止其全部后台会话并停用 " : "重新启用 ") + member.email + "？")
    )
      return;
    lock(true);
    fail("");
    try {
      setMembers(
        await (member
          ? api("staff.setEnabled", { email: member.email, enabled: !member.enabled })
          : api("staff.list")),
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void change();
  }, []);
  return (
    <section className="pp-stack">
      <h2>员工权限</h2>
      <p>停用会结束该账号的全部后台会话。重新启用后需要重新登录。</p>
      {error && (
        <p className="pp-error" role="alert">
          {error}
        </p>
      )}
      {members.map((m) => (
        <div className="pp-card pp-row" key={m.email}>
          <b>{jobs[m.email.split("@")[0]]}</b>
          <span>{m.email}</span>
          <span className="pp-chip">{!m.enabled ? "已停用" : m.enrolled ? "已启用" : "待注册验证器"}</span>
          <button
            className={"pp-btn small " + (m.enabled ? "danger" : "")}
            disabled={busy}
            onClick={() => void change(m)}
          >
            {m.enabled ? "停用" : "启用"}
          </button>
        </div>
      ))}
    </section>
  );
}
