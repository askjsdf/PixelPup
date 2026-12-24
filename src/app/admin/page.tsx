"use client";
import { useState, useEffect } from "react";
import { SystemShell } from "@/components/system/SystemShell";
import { api } from "@/components/system/client";
import { CatalogPanel, Dashboard, Publisher } from "@/components/system/OpsDesk";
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
];
export default function Admin() {
  const [user, set] = useState<any>(),
    [part, go] = useState(""),
    [error, fail] = useState("");
  useEffect(() => {
    api("me")
      .then(({ user }) => {
        if (!user) {
          location.replace("/account/?returnTo=" + encodeURIComponent(location.pathname + location.search));
          return;
        }
        set(user);
        go(new URLSearchParams(location.search).get("area") || "");
      })
      .catch((e) => fail(e.message));
  }, []);
  const tabs = areas.filter((x) => x[2].split(" ").includes(user?.role));
  const tab = tabs.find((x) => x[0] === part)?.[0] || tabs[0]?.[0];
  function pick(s: string) {
    history.replaceState(null, "", "/admin/?area=" + s);
    go(s);
  }
  return (
    <SystemShell eyebrow="PixelPup Operations / Local only" title="Back office">
      {error && <p className="pp-error">{error}</p>}
      {user && (
        <>
          <div className="pp-strip">
            {user.email} · {user.role}　仅本机演练，不会产生真实扣款或发货。
          </div>
          {!tabs.length ? (
            <p>
              当前账户无管理权限。
              <a className="pp-link" href="/account/">
                返回账户页
              </a>
              　
              <button
                className="pp-btn"
                onClick={async () => {
                  await api("auth.logout");
                  location.assign("/account/?returnTo=/admin/");
                }}
              >
                退出并切换到员工登录
              </button>
            </p>
          ) : (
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
          )}
          {tab === "desk" && <Dashboard owner={user.role === "owner"} go={pick} />}
          {(tab === "sku" || tab === "box") && <CatalogPanel key={tab} type={tab} />}
          {tab === "orders" && <CommerceAdmin />}
          {tab === "funds" && <MoneyAdmin />}
          {tab === "create" && <CreativeAdmin />}
          {tab === "posts" && <Publisher owner={user.role === "owner"} />}
        </>
      )}
    </SystemShell>
  );
}
