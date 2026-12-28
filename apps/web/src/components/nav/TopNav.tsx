import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { useBackdropClose } from "@/hooks/useBackdropClose";
import { NavIcon } from "./NavIcon";
import {
  activeLinkTo,
  buildAccountLinks,
  buildNavSections,
  QUICK_CREATE,
  sectionForPath,
  sectionLinks,
  type NavLink,
  type NavSection,
  type NavSectionKey,
} from "./navConfig";

type MenuKey = NavSectionKey | "create" | "account";

function Dropdown({
  open,
  onToggle,
  onClose,
  label,
  trigger,
  triggerClassName,
  align = "left",
  panelClassName = "",
  children,
}: {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  label: string;
  trigger: ReactNode;
  triggerClassName: string;
  align?: "left" | "right";
  panelClassName?: string;
  children: ReactNode;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onClose();
      buttonRef.current?.focus();
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={panelId}
          className={`nav-menu-in absolute top-full mt-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl shadow-slate-900/10 ${
            align === "right" ? "right-0" : "left-0"
          } ${panelClassName}`}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

function MenuLink({
  link,
  active,
  onSelect,
}: {
  link: NavLink;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <Link
      to={link.to}
      onClick={onSelect}
      aria-current={active ? "page" : undefined}
      className={`group flex items-start gap-3 rounded-xl px-3 py-2.5 transition-colors ${
        active ? "bg-blue-50" : "hover:bg-slate-50"
      }`}
    >
      <span
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${
          active
            ? "bg-brand text-white"
            : "bg-slate-100 text-slate-600 group-hover:bg-blue-100 group-hover:text-brand"
        }`}
      >
        <NavIcon name={link.icon} className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0">
        <span className={`block text-sm font-medium ${active ? "text-brand" : "text-slate-800"}`}>
          {link.label}
        </span>
        <span className="block text-xs leading-5 text-slate-500">{link.hint}</span>
      </span>
    </Link>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
      {children}
    </p>
  );
}

function SectionPanel({
  section,
  activeTo,
  onSelect,
}: {
  section: NavSection;
  activeTo: string | null;
  onSelect: () => void;
}) {
  return (
    <div className="grid gap-x-2 sm:grid-cols-2">
      {section.groups.map((group) => (
        <div key={group.label}>
          <GroupLabel>{group.label}</GroupLabel>
          {group.links.map((link) => (
            <MenuLink
              key={link.to}
              link={link}
              active={activeTo === link.to}
              onSelect={onSelect}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function topItemClass(active: boolean): string {
  return `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
    active ? "bg-blue-50 text-brand" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
  }`;
}

function SectionTabs({
  section,
  activeTo,
}: {
  section: NavSection;
  activeTo: string | null;
}) {
  return (
    <div className="border-t border-slate-100">
      <nav
        aria-label={`${section.label} pages`}
        className="scrollbar-none mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4"
      >
        {sectionLinks(section).map((link) => {
          const active = activeTo === link.to;
          return (
            <Link
              key={link.to}
              to={link.to}
              aria-current={active ? "page" : undefined}
              className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "border-brand text-brand"
                  : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
              }`}
            >
              <NavIcon name={link.icon} className="h-4 w-4" />
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function MobileDrawer({
  sections,
  accountLinks,
  pathname,
  here,
  user,
  onClose,
  onSignOut,
}: {
  sections: NavSection[];
  accountLinks: NavLink[];
  pathname: string;
  here: string;
  user: User | null;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const backdrop = useBackdropClose(onClose);

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      className="no-print fixed inset-0 z-[60] bg-slate-900/40 md:hidden"
      {...backdrop}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Main menu"
        className="nav-drawer-in absolute inset-y-0 right-0 flex w-80 max-w-[88vw] flex-col bg-white shadow-2xl"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-200 px-4">
          <span className="flex items-center gap-2 text-lg font-bold text-brand">
            <img src="/logo.png" alt="" className="h-8 w-8" />
            YiSuan
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand"
          >
            <NavIcon name="close" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-3">
          <MenuLink
            link={{ to: "/", label: "Dashboard", hint: "Tax progress at a glance", icon: "home" }}
            active={pathname === "/"}
            onSelect={onClose}
          />

          {sections.map((section) => {
            const activeTo = activeLinkTo(pathname, sectionLinks(section));
            return (
              <div key={section.key} className="mt-3">
                <p className="px-3 pb-1 text-xs font-semibold text-slate-900">{section.label}</p>
                {sectionLinks(section).map((link) => (
                  <MenuLink
                    key={link.to}
                    link={link}
                    active={activeTo === link.to}
                    onSelect={onClose}
                  />
                ))}
              </div>
            );
          })}

          <div className="mt-3">
            <p className="px-3 pb-2 text-xs font-semibold text-slate-900">Create new</p>
            <div className="grid grid-cols-2 gap-2 px-2">
              {QUICK_CREATE.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  onClick={onClose}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 hover:border-brand hover:text-brand"
                >
                  <NavIcon name={link.icon} className="h-4 w-4 shrink-0" />
                  <span className="truncate">{link.label}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="mt-3">
            <p className="px-3 pb-1 text-xs font-semibold text-slate-900">Account</p>
            {accountLinks.map((link) => (
              <MenuLink key={link.to} link={link} active={here === link.to} onSelect={onClose} />
            ))}
          </div>
        </div>

        <AccountFooter user={user} onNavigate={onClose} onSignOut={onSignOut} />
      </div>
    </div>
  );
}

function AccountSummary({ user }: { user: User | null }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-slate-800">
        {user?.email ?? (isSupabaseConfigured ? "Not signed in" : "Local workspace")}
      </p>
      <p className="text-xs text-slate-500">
        {isSupabaseConfigured ? "Synced to the cloud" : "Data stays on this computer"}
      </p>
    </div>
  );
}

function AccountFooter({
  user,
  onNavigate,
  onSignOut,
}: {
  user: User | null;
  onNavigate: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
      <AccountSummary user={user} />
      {user ? (
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          <NavIcon name="signOut" className="h-4 w-4" />
          Sign out
        </button>
      ) : isSupabaseConfigured ? (
        <Link
          to="/login"
          onClick={onNavigate}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-dark"
        >
          <NavIcon name="signIn" className="h-4 w-4" />
          Sign in
        </Link>
      ) : null}
    </div>
  );
}

export function TopNav({ formB, user }: { formB: boolean; user: User | null }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const hamburgerRef = useRef<HTMLButtonElement>(null);

  const sections = useMemo(() => buildNavSections({ formB }), [formB]);
  const accountLinks = useMemo(() => buildAccountLinks({ cloud: isSupabaseConfigured }), []);

  const { pathname, search } = location;
  const here = `${pathname}${search}`;
  const activeSection = sectionForPath(pathname, sections);
  const activeSectionTo = activeSection
    ? activeLinkTo(pathname, sectionLinks(activeSection))
    : null;
  const accountActive = pathname === "/settings" || pathname === "/team";

  useEffect(() => {
    setOpenMenu(null);
    setDrawerOpen(false);
  }, [pathname, search, location.hash]);

  const closeMenu = useCallback(() => setOpenMenu(null), []);
  const toggle = (key: MenuKey) => () =>
    setOpenMenu((current) => (current === key ? null : key));
  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    hamburgerRef.current?.focus();
  }, []);

  const signOut = async () => {
    setOpenMenu(null);
    setDrawerOpen(false);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
      return;
    }
    navigate("/login");
  };

  const initial = user?.email?.[0]?.toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2 text-lg font-bold text-brand"
          >
            <img src="/logo.png" alt="" className="h-9 w-9" />
            YiSuan
          </Link>

          <nav aria-label="Main" className="ml-2 hidden items-center gap-1 md:flex">
            <Link
              to="/"
              aria-current={pathname === "/" ? "page" : undefined}
              className={topItemClass(pathname === "/")}
            >
              <NavIcon name="home" className="h-4 w-4" />
              Dashboard
            </Link>
            {sections.map((section) => (
              <Dropdown
                key={section.key}
                open={openMenu === section.key}
                onToggle={toggle(section.key)}
                onClose={closeMenu}
                label={`${section.label} menu`}
                triggerClassName={topItemClass(activeSection?.key === section.key)}
                panelClassName="w-[34rem] max-w-[calc(100vw-2rem)]"
                trigger={
                  <>
                    {section.label}
                    <NavIcon
                      name="chevronDown"
                      className={`h-4 w-4 transition-transform ${
                        openMenu === section.key ? "rotate-180" : ""
                      }`}
                    />
                  </>
                }
              >
                <SectionPanel
                  section={section}
                  activeTo={activeLinkTo(pathname, sectionLinks(section))}
                  onSelect={closeMenu}
                />
              </Dropdown>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {!isSupabaseConfigured && (
              <span
                title="Records are stored on this computer"
                className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200 lg:inline-flex"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Local mode
              </span>
            )}

            <Dropdown
              open={openMenu === "create"}
              onToggle={toggle("create")}
              onClose={closeMenu}
              label="Create new"
              align="right"
              panelClassName="w-72"
              triggerClassName="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              trigger={
                <>
                  <NavIcon name="plus" className="h-4 w-4" />
                  <span className="hidden sm:inline">New</span>
                </>
              }
            >
              <GroupLabel>Create new</GroupLabel>
              {QUICK_CREATE.map((link) => (
                <MenuLink key={link.to} link={link} active={false} onSelect={closeMenu} />
              ))}
            </Dropdown>

            <div className="hidden md:block">
              <Dropdown
                open={openMenu === "account"}
                onToggle={toggle("account")}
                onClose={closeMenu}
                label="Account and settings"
                align="right"
                panelClassName="w-72"
                triggerClassName={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                  accountActive || openMenu === "account"
                    ? "bg-brand text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
                trigger={initial ?? <NavIcon name="settings" className="h-[18px] w-[18px]" />}
              >
                <div className="border-b border-slate-100 px-3 pb-3 pt-2">
                  <AccountSummary user={user} />
                </div>
                <div className="pt-1">
                  {accountLinks.map((link) => (
                    <MenuLink
                      key={link.to}
                      link={link}
                      active={here === link.to}
                      onSelect={closeMenu}
                    />
                  ))}
                </div>
                {isSupabaseConfigured ? (
                  <div className="mt-1 border-t border-slate-100 pt-1">
                    {user ? (
                      <button
                        type="button"
                        onClick={signOut}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <NavIcon name="signOut" className="h-[18px] w-[18px] text-slate-500" />
                        Sign out
                      </button>
                    ) : (
                      <Link
                        to="/login"
                        onClick={closeMenu}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-brand hover:bg-blue-50"
                      >
                        <NavIcon name="signIn" className="h-[18px] w-[18px]" />
                        Sign in
                      </Link>
                    )}
                  </div>
                ) : null}
              </Dropdown>
            </div>

            <button
              ref={hamburgerRef}
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <NavIcon name="menu" />
            </button>
          </div>
        </div>

        {activeSection ? (
          <SectionTabs section={activeSection} activeTo={activeSectionTo} />
        ) : null}
      </header>

      {drawerOpen ? (
        <MobileDrawer
          sections={sections}
          accountLinks={accountLinks}
          pathname={pathname}
          here={here}
          user={user}
          onClose={closeDrawer}
          onSignOut={signOut}
        />
      ) : null}
    </>
  );
}
