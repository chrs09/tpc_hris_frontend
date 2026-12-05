import { useCallback, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LayoutList, Smartphone, Ticket } from "lucide-react";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import NavigationLayoutCard from "../../components/settings/NavigationLayoutCard";
import MobileAppVersionSettings from "../../components/settings/MobileAppVersionSettings";
import TicketCategoriesSettings from "../../components/settings/TicketCategoriesSettings";

// Administrator -> Settings: one section per module, picked from the list
// on the left (a row of buttons on phones). The section is kept in the URL
// (?section=tickets) so a link can open it directly. Every section stays
// mounted, so switching is instant and each entry in the list can show a
// live summary of its section.
const SECTIONS = [
  {
    key: "navigation",
    label: "Navigation",
    icon: LayoutList,
    hint: "Sidebar order and phone bar",
    title: "Navigation",
    description: "Your own sidebar order and phone bottom bar.",
  },
  {
    key: "mobile",
    label: "Mobile app",
    icon: Smartphone,
    hint: "Driver app version",
    title: "Mobile app",
    description: "Which app version drivers are asked to install, and the builds to choose from.",
  },
  {
    key: "tickets",
    label: "Tickets",
    icon: Ticket,
    hint: "Categories and teams",
    title: "Ticket categories",
    description: "What tickets can be filed under, and which team gets them.",
  },
];

export default function SettingsPage() {
  const canEditPage = usePageCanEdit();
  const [params, setParams] = useSearchParams();
  const current = SECTIONS.some((s) => s.key === params.get("section"))
    ? params.get("section")
    : SECTIONS[0].key;
  const [summaries, setSummaries] = useState({});

  const open = (key) => {
    const next = new URLSearchParams(params);
    next.set("section", key);
    setParams(next, { replace: true });
  };

  // Each section reports a one-line summary for its entry in the list.
  const setSummary = (key, text) =>
    setSummaries((prev) => (prev[key] === text ? prev : { ...prev, [key]: text }));
  const mobileSummary = useCallback((text) => setSummary("mobile", text), []);
  const ticketSummary = useCallback((text) => setSummary("tickets", text), []);

  const section = SECTIONS.find((s) => s.key === current);

  return (
    <div className="space-y-5">
      <SectionTabs group="Administrator" />

      <h1 className="text-2xl font-bold text-fg">Settings</h1>

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-20 lg:w-60 lg:shrink-0">
          <ul className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-col lg:gap-1 lg:overflow-visible lg:pb-0">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const active = s.key === current;
              return (
                <li key={s.key} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => open(s.key)}
                    aria-current={active ? "page" : undefined}
                    className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-fg-muted hover:bg-surface-hover hover:text-fg"
                    }`}
                  >
                    <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{s.label}</span>
                      <span
                        className={`hidden truncate text-xs lg:block ${
                          active ? "text-primary/80" : "text-fg-subtle"
                        }`}
                      >
                        {summaries[s.key] || s.hint}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section aria-labelledby="settings-section-title" className="min-w-0 flex-1 space-y-5">
          <header>
            <h2 id="settings-section-title" className="text-lg font-semibold text-fg">
              {section.title}
            </h2>
            <p className="mt-0.5 text-sm text-fg-muted">{section.description}</p>
          </header>

          <div hidden={current !== "navigation"}>
            <NavigationLayoutCard canEdit={canEditPage} />
          </div>
          <div hidden={current !== "mobile"}>
            <MobileAppVersionSettings canEditPage={canEditPage} onSummary={mobileSummary} />
          </div>
          <div hidden={current !== "tickets"}>
            <TicketCategoriesSettings onSummary={ticketSummary} />
          </div>
        </section>
      </div>
    </div>
  );
}
