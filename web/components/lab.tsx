"use client";

import {
  PageActions,
  PageContent,
  PageDescription,
  PageHeader,
  PageTitle,
  Surface,
  SurfaceContent,
  SurfaceDescription,
  SurfaceHeader,
  SurfaceTitle,
} from "@moritzbrantner/ui/shell";
import { Button } from "@moritzbrantner/ui/components/stable/button";
import { Checkbox } from "@moritzbrantner/ui/components/stable/checkbox";
import {
  DescriptionList,
  DescriptionListDetail,
  DescriptionListItem,
  DescriptionListTerm,
} from "@moritzbrantner/ui/components/stable/description-list";
import { Input } from "@moritzbrantner/ui/components/stable/input";
import { Label } from "@moritzbrantner/ui/components/stable/label";
import { NativeSelect } from "@moritzbrantner/ui/components/stable/native-select";
import { cn } from "@moritzbrantner/ui/lib/cn";
import { useId, type ComponentProps, type ReactNode } from "react";
import { experimentById, type Experiment as ExperimentInfo } from "@/lib/experiments";

export function LabPage(props: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <PageContent className="grid-cols-1">
      <PageHeader>
        <div className="grid gap-1">
          <PageTitle>{props.title}</PageTitle>
          <PageDescription>{props.description}</PageDescription>
        </div>
        {props.action ? <PageActions>{props.action}</PageActions> : null}
      </PageHeader>
      {props.children}
    </PageContent>
  );
}

/** A framed area whose children bring no padding of their own. */
export function Board({ className, ...props }: ComponentProps<typeof Surface>) {
  return (
    <Surface
      className={cn("grid grid-cols-1 gap-6 px-[var(--ui-surface-padding-md)]", className)}
      {...props}
    />
  );
}

/** One experiment. The page header already shows its title. Holds a Result and its Controls. */
export function Experiment({ id, children }: { id: ExperimentInfo["id"]; children: ReactNode }) {
  return (
    <Board
      id={id}
      aria-label={experimentById(id).title}
      className="lg:grid-cols-[minmax(0,1fr)_20rem]"
    >
      {children}
    </Board>
  );
}

/** On a phone the controls come right after the first child, which is the stage. */
export function Result({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "contents min-w-0 content-start gap-5 lg:grid max-lg:[&>*]:min-w-0 max-lg:[&>:not(:first-child)]:order-2",
        className,
      )}
      {...props}
    />
  );
}

export function Controls({ className, ...props }: ComponentProps<"aside">) {
  return (
    <aside
      aria-label="Controls"
      className={cn("order-1 grid min-w-0 content-start gap-4 lg:order-none", className)}
      {...props}
    />
  );
}

/** The declarations that the stage currently uses. */
export function RuleList({ rules }: { rules: readonly string[] }) {
  return (
    <pre
      aria-label="Active CSS rules"
      className="overflow-x-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs leading-5"
    >
      {rules.join("\n")}
    </pre>
  );
}

/** What a model computed for the stage above it. */
export function Trace({ className, ...props }: ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "grid min-w-0 gap-3 border-t border-border pt-4 first:border-t-0 first:pt-0",
        className,
      )}
      {...props}
    />
  );
}

export function TraceHeading(props: { title: string; note?: ReactNode; code?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-sm font-medium">{props.title}</h3>
        {props.note ? <span className="text-xs text-muted-foreground">{props.note}</span> : null}
      </div>
      {props.code ? <code className="font-mono text-xs">{props.code}</code> : null}
    </div>
  );
}

export function Metrics({ className, ...props }: ComponentProps<typeof DescriptionList>) {
  return (
    <DescriptionList
      className={cn("gap-0 sm:grid sm:grid-cols-2 sm:gap-x-8", className)}
      {...props}
    />
  );
}

export function Metric({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <DescriptionListItem className="flex justify-between gap-4 py-1.5 last:pb-1.5 sm:gap-4">
      <DescriptionListTerm className="font-normal">{label}</DescriptionListTerm>
      <DescriptionListDetail className="text-right font-mono text-xs leading-5 tabular-nums">
        {value}
      </DescriptionListDetail>
    </DescriptionListItem>
  );
}

export function TraceNote({ className, ...props }: ComponentProps<"p">) {
  return (
    <p
      className={cn("max-w-prose text-sm leading-6 text-muted-foreground", className)}
      {...props}
    />
  );
}

/** A small button that shows its pressed state. */
export function ToolButton({ variant, ...props }: ComponentProps<typeof Button>) {
  const pressed = props["aria-pressed"] === true || props["aria-pressed"] === "true";
  return <Button size="sm" variant={variant ?? (pressed ? "default" : "outline")} {...props} />;
}

/** One sentence under a control about what it does. */
export function Hint({ id, children }: { id: string; children?: ReactNode }) {
  return children ? (
    <p id={id} className="text-xs leading-5 text-muted-foreground">
      {children}
    </p>
  ) : null;
}

export function Pick({
  label,
  className,
  hint,
  ...props
}: { label: string; hint?: string } & ComponentProps<typeof NativeSelect>) {
  const id = useId();
  return (
    <div className={cn("grid gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        className="w-full"
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...props}
      />
      <Hint id={`${id}-hint`}>{hint}</Hint>
    </div>
  );
}

export function SelectField(props: {
  label: string;
  value: string;
  options: readonly string[];
  hint?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Pick
      label={props.label}
      value={props.value}
      hint={props.hint}
      onChange={(event) => props.onChange(event.target.value)}
    >
      {props.options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </Pick>
  );
}

export function ToggleField(props: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="-ml-3 flex items-center">
      <Checkbox
        id={id}
        checked={props.checked}
        disabled={props.disabled}
        onCheckedChange={(checked) => props.onChange(checked === true)}
      />
      <Label htmlFor={id} className="min-h-10 flex-1 cursor-pointer">
        {props.label}
      </Label>
    </div>
  );
}

export function PhaseList({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("grid divide-y divide-border border-y border-border text-sm", className)}
      {...props}
    />
  );
}

/** Phase, input, outcome. */
export function PhaseRow({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "grid gap-x-4 gap-y-0.5 py-2 text-muted-foreground sm:grid-cols-[10rem_minmax(0,1fr)_minmax(0,1.4fr)] [&>strong]:font-medium [&>strong]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** A titled part of a page that has more than one. */
export function Panel({
  id,
  title,
  description,
  children,
  ...props
}: {
  id: string;
  title: string;
  description?: ReactNode;
} & Omit<ComponentProps<typeof Surface>, "id" | "title">) {
  return (
    <Surface aria-labelledby={id} className="grid content-start gap-4" {...props}>
      <SurfaceHeader>
        <SurfaceTitle id={id}>{title}</SurfaceTitle>
        {description ? <SurfaceDescription>{description}</SurfaceDescription> : null}
      </SurfaceHeader>
      <SurfaceContent className="grid grid-cols-1 content-start gap-5">{children}</SurfaceContent>
    </Surface>
  );
}

/** Selects next to a sentence about what is selected. */
export function Selector({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}
      {...props}
    />
  );
}

export function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1 text-sm leading-6 text-muted-foreground [&_ul]:list-disc [&_ul]:pl-4">
      <h4 className="font-medium text-foreground">{title}</h4>
      {children}
    </div>
  );
}

/** A labelled text, number or file input. */
export function InputField({
  label,
  className,
  hint,
  ...props
}: { label: string; hint?: string } & ComponentProps<typeof Input>) {
  const id = useId();
  return (
    <div className={cn("grid min-w-0 gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        className="pointer-coarse:min-h-10"
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...props}
      />
      <Hint id={`${id}-hint`}>{hint}</Hint>
    </div>
  );
}
