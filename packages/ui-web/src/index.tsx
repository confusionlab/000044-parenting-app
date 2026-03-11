import type { ComponentPropsWithoutRef, PropsWithChildren } from "react";

import { clsx } from "clsx";

export function Shell({ children }: PropsWithChildren) {
  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "linear-gradient(180deg, var(--color-sky) 0%, var(--color-paper) 22%, var(--color-paper-strong) 100%)",
        color: "var(--color-ink)",
      }}
    >
      {children}
    </div>
  );
}

export function TopBar({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: "var(--space-md)",
        alignItems: "flex-start",
        marginBottom: "var(--space-lg)",
        flexWrap: "wrap",
      }}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.05 }}>{title}</h1>
        {subtitle ? (
          <p style={{ margin: "8px 0 0", color: "var(--color-ink-soft)", maxWidth: 680 }}>{subtitle}</p>
        ) : null}
      </div>
      {actions}
    </div>
  );
}

export function Grid({
  children,
  minWidth = 280,
}: PropsWithChildren<{ minWidth?: number }>) {
  return (
    <div
      style={{
        display: "grid",
        gap: "var(--space-md)",
        gridTemplateColumns: `repeat(auto-fit, minmax(${minWidth}px, 1fr))`,
      }}
    >
      {children}
    </div>
  );
}

export function Card({
  children,
  title,
  subtitle,
  tone = "paper",
}: PropsWithChildren<{ title?: string; subtitle?: string; tone?: "paper" | "sky" | "sand" | "grass" }>) {
  const background = {
    paper: "var(--color-paper-strong)",
    sky: "rgba(216, 240, 255, 0.7)",
    sand: "rgba(247, 233, 198, 0.8)",
    grass: "rgba(214, 239, 199, 0.8)",
  }[tone];

  return (
    <section
      style={{
        background,
        border: "1px solid var(--color-line)",
        borderRadius: "var(--radius-lg)",
        boxShadow: "var(--shadow-card)",
        padding: "var(--space-lg)",
      }}
    >
      {title ? <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2> : null}
      {subtitle ? <p style={{ margin: "6px 0 0", color: "var(--color-ink-soft)" }}>{subtitle}</p> : null}
      {(title || subtitle) && children ? <div style={{ marginTop: "var(--space-md)" }}>{children}</div> : children}
    </section>
  );
}

export function Button({
  className,
  tone = "primary",
  ...props
}: ComponentPropsWithoutRef<"button"> & { tone?: "primary" | "secondary" | "danger" | "ghost" }) {
  const colors = {
    primary: {
      background: "var(--color-ink)",
      color: "var(--color-paper-strong)",
      border: "transparent",
    },
    secondary: {
      background: "var(--color-sun)",
      color: "var(--color-ink)",
      border: "transparent",
    },
    danger: {
      background: "var(--color-danger)",
      color: "var(--color-paper-strong)",
      border: "transparent",
    },
    ghost: {
      background: "transparent",
      color: "var(--color-ink)",
      border: "1px solid var(--color-line)",
    },
  }[tone];

  return (
    <button
      className={clsx(className)}
      {...props}
      style={{
        appearance: "none",
        borderRadius: 999,
        border: colors.border,
        background: colors.background,
        color: colors.color,
        padding: "11px 16px",
        fontSize: 14,
        fontWeight: 700,
        cursor: "pointer",
        ...props.style,
      }}
    />
  );
}

export function Input(props: ComponentPropsWithoutRef<"input">) {
  return (
    <input
      {...props}
      style={{
        width: "100%",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-line)",
        padding: "12px 14px",
        fontSize: 14,
        color: "var(--color-ink)",
        background: "var(--color-paper-strong)",
        ...props.style,
      }}
    />
  );
}

export function TextArea(props: ComponentPropsWithoutRef<"textarea">) {
  return (
    <textarea
      {...props}
      style={{
        width: "100%",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-line)",
        padding: "12px 14px",
        fontSize: 14,
        color: "var(--color-ink)",
        background: "var(--color-paper-strong)",
        minHeight: 96,
        resize: "vertical",
        ...props.style,
      }}
    />
  );
}

export function Badge({
  children,
  tone = "sky",
}: PropsWithChildren<{ tone?: "sky" | "sand" | "grass" | "danger" }>) {
  const background = {
    sky: "var(--color-sky)",
    sand: "var(--color-sand)",
    grass: "var(--color-grass)",
    danger: "rgba(240, 123, 114, 0.18)",
  }[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "6px 10px",
        borderRadius: 999,
        background,
        color: "var(--color-ink)",
        fontSize: 12,
        fontWeight: 700,
      }}
    >
      {children}
    </span>
  );
}

export function Stack({ children }: PropsWithChildren) {
  return <div style={{ display: "grid", gap: "var(--space-md)" }}>{children}</div>;
}
