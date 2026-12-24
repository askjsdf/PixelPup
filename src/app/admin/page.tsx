"use client";
import { useState, useEffect } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { api } from "@/components/system/client";
import { CatalogPanel, Dashboard, Publisher } from "@/components/system/OpsDesk";
import { StaffAuth, StaffRoster, type StaffSession } from "@/components/system/StaffAuth";
import MoneyAdmin from "@/components/system/MoneyAdmin";
import CreativeAdmin from "@/components/system/CreativeAdmin";
import CommerceAdmin from "@/components/system/CommerceAdmin";
const areas = [
  ["desk", "今日待办", "owner operator"],
  ["sku", "单品与供应", "owner"],
  ["box", "礼盒与售价", "owner"],
  ["orders", "订单与生产", "owner operator warehouse factory"],
  ["funds", "积分与资金", "owner"],
  ["create", "创作与配方", "owner creator"],
  ["posts", "内容与授权", "owner operator"],
  ["team", "员工权限", "owner"],
];
export default function Admin() {
  const [session, set] = useState<StaffSession | null>();
  const [part, go] = useState("");
  const [error, fail] = useState("");
  const [renewing, renew] = useState(false);
  const [now, tick] = useState(Date.now);
  const user = session?.user;
  function requestValidation() {
    renew(true);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    let gone = false;
    const check = () =>
      api<StaffSession>("me")
        .then((s) => {
          if (!gone) {
            set(s.user ? s : null);
            fail("");
          }
        })
        .catch((e) => {
          if (!gone) {
            fail(e.message);
            if (e.status === 409) location.reload();
          }
        });
    go(new URLSearchParams(location.search).get("area") || "");
    void check();
    window.addEventListener("pp-staff-renew", requestValidation);
    window.addEventListener("focus", check);
    const poll = setInterval(check, 30000),
      clock = setInterval(() => tick(Date.now()), 5000);
    return () => {
      gone = true;
      window.removeEventListener("pp-staff-renew", requestValidation);
      window.removeEventListener("focus", check);
      clearInterval(poll);
      clearInterval(clock);
    };
  }, []);
  const tabs = areas.filter((x) => x[2].split(" ").includes(user?.role || ""));
  const tab = tabs.find((x) => x[0] === part)?.[0] || tabs[0]?.[0];
  const expired = !session || now >= Date.parse(session.freshUntil);
  function signed(s: StaffSession) {
    renew(false);
    fail("");
    set(s);
    tick(Date.now());
  }
  function pick(s: string) {
    history.replaceState(null, "", "/admin/?area=" + s);
    go(s);
  }
  return (
    <SystemShell eyebrow="PixelPup Operations / Local only" title="Back office">
      {error && (
        <p className="pp-error" role="alert">
          {error}
        </p>
      )}
      {session === null && <StaffAuth onSigned={signed} />}
      {user && session && (
        <>
          <div className="pp-strip pp-row">
            <span>{user.email}</span>
            <span>
              {expired
                ? "敏感操作需重新验证"
                : "敏感操作已验证至 " + new Date(session.freshUntil).toLocaleTimeString()}
            </span>
            <button className="pp-btn small" onClick={requestValidation}>
              重新验证
            </button>
            <button
              className="pp-link"
              onClick={async () => {
                try {
                  await api("staff.logout");
                  location.replace("/admin/");
                } catch (e) {
                  fail((e as Error).message);
                }
              }}
            >
              退出后台
            </button>
          </div>
          {renewing && <StaffAuth user={user} onSigned={signed} cancel={() => renew(false)} />}
          <nav className="pp-row" aria-label="管理工作区">
            {tabs.map(([k, label]) => (
              <button
                key={k}
                className={"pp-btn small " + (tab === k ? "primary" : "")}
                onClick={() => pick(k)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div
            className="pp-stack"
            key={user.id}
            onClickCapture={(e) => {
              if (
                e.target instanceof Element &&
                e.target.closest('a[href*="production="]') &&
                Date.now() >= Date.parse(session.freshUntil)
              ) {
                e.preventDefault();
                requestValidation();
              }
            }}
          >
            {tab === "desk" && <Dashboard owner={user.role === "owner"} go={pick} />}
            {(tab === "sku" || tab === "box") && <CatalogPanel key={tab} type={tab} />}
            {tab === "orders" && <CommerceAdmin />}
            {tab === "funds" && <MoneyAdmin />}
            {tab === "create" && <CreativeAdmin />}
            {tab === "posts" && <Publisher owner={user.role === "owner"} />}
            {tab === "team" && <StaffRoster />}
          </div>
        </>
      )}
    </SystemShell>
  );
}
