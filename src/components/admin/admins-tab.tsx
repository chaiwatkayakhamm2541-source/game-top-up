import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLang } from "@/lib/i18n";
import { adminAddAdmin, adminListAdmins, adminRemoveAdmin } from "@/lib/shop/store";

export function AdminsTab() {
  const { tx } = useLang();
  const [data, setData] = useState<{ fromEnv: string[]; fromWeb: string[] } | null>(null);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    adminListAdmins()
      .then(setData)
      .catch(() => setMessage(tx("โหลดไม่สำเร็จ", "Could not load")));
  }, [tx]);
  useEffect(load, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    const result = await adminAddAdmin({ data: { email } });
    setMessage(result.ok ? tx("เพิ่มแล้ว", "Added") : tx("อีเมลไม่ถูกต้อง", "Invalid email"));
    if (result.ok) setEmail("");
    load();
  }

  async function remove(target: string) {
    if (!window.confirm(tx(`เอา ${target} ออกจากแอดมิน?`, `Remove ${target} as admin?`))) return;
    const result = await adminRemoveAdmin({ data: { email: target } });
    setMessage(result.ok ? tx("เอาออกแล้ว", "Removed") : tx("เอาตัวเองออกไม่ได้", "You can't remove yourself"));
    load();
  }

  if (!data) return <p className="muted">{message || tx("กำลังโหลด…", "Loading…")}</p>;

  return (
    <div className="card admins">
      <p className="hint">
        {tx(
          "แอดมินเข้าหน้าหลังร้าน ดูออเดอร์ แก้ราคา และบัญชีรับเงินได้ ให้เฉพาะคนที่ไว้ใจ",
          "Admins can see orders and change prices and the payment account. Only add people you trust.",
        )}
      </p>
      <ul className="admin-list">
        {data.fromEnv.map((item) => (
          <li key={`env-${item}`}>
            <span>{item}</span>
            <small className="muted">{tx("ตั้งในไฟล์ .env", "Set in .env")}</small>
          </li>
        ))}
        {data.fromWeb.map((item) => (
          <li key={item}>
            <span>{item}</span>
            <button className="btn btn-sm btn-danger" type="button" onClick={() => void remove(item)}>
              {tx("เอาออก", "Remove")}
            </button>
          </li>
        ))}
      </ul>
      <form className="admin-add" onSubmit={add}>
        <input
          type="email"
          placeholder={tx("อีเมลแอดมินใหม่", "New admin email")}
          aria-label={tx("อีเมลแอดมินใหม่", "New admin email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button className="btn btn-primary btn-sm" type="submit">
          {tx("เพิ่มแอดมิน", "Add admin")}
        </button>
      </form>
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
