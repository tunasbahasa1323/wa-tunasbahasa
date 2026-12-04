import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";

type PushSubscriptionRow = { endpoint: string; p256dh: string; auth: string; employee_id: string };

function configure() {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!subject || !publicKey || !privateKey) {
    console.error("[web-push] VAPID environment belum lengkap", { hasSubject: Boolean(subject), hasPublicKey: Boolean(publicKey), hasPrivateKey: Boolean(privateKey) });
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

export async function notifyEmployees(client: SupabaseClient, payload: { title: string; body: string; url: string; conversationId?: string }) {
  if (!configure()) return;
  const { data: access } = await client.from("wa_crm_employee_access").select("employee_id").eq("access_enabled", true);
  const employeeIds = (access ?? []).map((row) => row.employee_id).filter(Boolean);
  if (!employeeIds.length) return;
  const { data: subscriptions, error } = await client.from("wa_crm_push_subscriptions").select("endpoint, p256dh, auth, employee_id").in("employee_id", employeeIds);
  if (error || !subscriptions?.length) {
    if (error) console.error("[web-push] Gagal mengambil subscription", error.message);
    return;
  }
  console.info("[web-push] Mengirim notifikasi", { count: subscriptions.length, conversationId: payload.conversationId });
  const body = JSON.stringify(payload);
  await Promise.allSettled((subscriptions as PushSubscriptionRow[]).map(async (subscription) => {
    try {
      await webpush.sendNotification({ endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth } }, body, { TTL: 86400, urgency: "high" });
    } catch (deliveryError) {
      const statusCode = (deliveryError as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) await client.from("wa_crm_push_subscriptions").delete().eq("endpoint", subscription.endpoint);
    }
  }));
}
