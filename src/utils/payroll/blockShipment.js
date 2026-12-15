import toast from "react-hot-toast";
import { confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";
import { blockShipment, unblockShipment } from "../../api/payroll/blockedShipments";

// Shared by Payroll -> Blocked shipments and the trip View window's
// payroll block panel (superadmin only).

export const isSuperadmin = () => {
  try {
    return localStorage.getItem("role") === "superadmin";
  } catch {
    return false;
  }
};

const runLine = (r) => `${r.department} · ${r.period} (${r.status.replace(/_/g, " ").toLowerCase()})`;

// Asks before blocking: a warning when the trip was already paid / in an
// approved run, a note when a generated run must be regenerated, else a
// plain confirmation.
export async function confirmAndBlock({ shipmentNo, reason, trips = [] }) {
  const runs = trips.flatMap((t) => t.pay_runs || []);
  const final = runs.filter((r) => r.stage === "final");
  const generated = runs.filter((r) => r.stage === "generated");
  const others = trips.flatMap((t) => (t.shipment_numbers || []).filter((n) => n !== shipmentNo));
  const lines = [
    trips.length
      ? `Block shipment ${shipmentNo}? Its whole trip (${trips.map((t) => t.trip_code || `#${t.trip_id}`).join(", ")}) is left out of every pay run and of incentives, for the driver and all helpers.`
      : `Block shipment ${shipmentNo}? No trip carries it yet; the trip that does later is left out of pay runs and incentives.`,
    others.length ? `Also on this trip: ${others.join(", ")}.` : "",
    final.length
      ? `Already paid or approved in: ${final.map(runLine).join("; ")}. Those runs won't change, so recover any pay by hand.`
      : "",
    generated.length
      ? `Still in generated run(s): ${generated.map(runLine).join("; ")}. Regenerate them to drop the trip.`
      : "",
  ].filter(Boolean);
  const ok = await confirmDialog(lines.join("\n\n"), {
    title: final.length ? "Already paid: block anyway?" : "Block from payroll?",
    confirmText: "Block",
  });
  if (!ok) return false;
  try {
    await blockShipment(shipmentNo, reason);
    toast.success(`Shipment ${shipmentNo} blocked from payroll.`);
    return true;
  } catch (err) {
    toast.error(err?.response?.data?.detail || "Couldn't block the shipment.");
    return false;
  }
}

export async function askAndUnblock(block) {
  const reason = await promptDialog(`Unblock shipment ${block.shipment_no}? Its trip is paid again from the next generate. Reason (required):`);
  if (reason === null) return false;
  if (!reason.trim()) {
    toast.error("A reason is required to unblock.");
    return false;
  }
  try {
    await unblockShipment(block.id, reason.trim());
    toast.success(`Shipment ${block.shipment_no} unblocked.`);
    return true;
  } catch (err) {
    toast.error(err?.response?.data?.detail || "Couldn't unblock the shipment.");
    return false;
  }
}

