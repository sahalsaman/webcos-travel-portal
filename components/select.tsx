"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";

type NativeLikeSelectProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, "children"> & { children?: React.ReactNode };

function items(children: React.ReactNode): React.ReactNode[] {
  return React.Children.toArray(children).flatMap<React.ReactNode>((child) => {
    if (!React.isValidElement(child)) return [];
    if (child.type === React.Fragment) return items((child as React.ReactElement<{ children?: React.ReactNode }>).props.children);
    if (child.type === "optgroup") {
      const group = (child as React.ReactElement<React.OptgroupHTMLAttributes<HTMLOptGroupElement>>).props;
      const options = items(group.children);
      return options.length ? [<SelectPrimitive.Group key={`group-${group.label}`}><SelectPrimitive.Label className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</SelectPrimitive.Label>{options}</SelectPrimitive.Group>] : [];
    }
    if (child.type !== "option") return [];
    const option = (child as React.ReactElement<React.OptionHTMLAttributes<HTMLOptionElement>>).props;
    const value = option.value ?? (typeof option.children === "string" ? option.children : "");
    return <SelectPrimitive.Item key={String(value)} value={String(value)} disabled={option.disabled} className="relative flex w-full cursor-default select-none items-center rounded-sm py-2 pl-8 pr-3 text-sm outline-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"><span className="absolute left-2 flex size-4 items-center justify-center"><SelectPrimitive.ItemIndicator><Check className="size-4" /></SelectPrimitive.ItemIndicator></span><SelectPrimitive.ItemText>{option.children}</SelectPrimitive.ItemText></SelectPrimitive.Item>;
  });
}

/** Shadcn/Radix select with the native API used across the portal. */
const Select = React.forwardRef<HTMLButtonElement, NativeLikeSelectProps>(({ className, children, value, defaultValue, onChange, disabled, name, required, "aria-label": ariaLabel, ...props }, ref) => {
  const notify = (nextValue: string) => onChange?.({ target: { value: nextValue, name }, currentTarget: { value: nextValue, name } } as React.ChangeEvent<HTMLSelectElement>);
  return <SelectPrimitive.Root value={value === undefined ? undefined : String(value)} defaultValue={defaultValue === undefined ? undefined : String(defaultValue)} onValueChange={notify} disabled={disabled} name={name} required={required}>
    <SelectPrimitive.Trigger ref={ref} aria-label={ariaLabel} className={cn("flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-left text-sm shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[placeholder]:text-muted-foreground", className)} {...(props as unknown as React.ComponentProps<typeof SelectPrimitive.Trigger>)}>
      <SelectPrimitive.Value placeholder="Select an option" />
      <SelectPrimitive.Icon><ChevronDown className="size-4 text-muted-foreground" /></SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content position="popper" sideOffset={4} className="z-[100] max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md">
        <SelectPrimitive.ScrollUpButton className="flex h-7 items-center justify-center"><ChevronUp className="size-4" /></SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="p-1">{items(children)}</SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="flex h-7 items-center justify-center"><ChevronDown className="size-4" /></SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  </SelectPrimitive.Root>;
});
Select.displayName = "Select";

export { Select };
