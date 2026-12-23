"use client";

/**
 * The list view's "Dates" button: which extra dates each row shows (listColumns.ts). The menu stays open while
 * several are picked.
 *
 * @module components/cases/ListColumnsMenu
 */

import { CaretDownIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LIST_COLUMNS, toggleListColumn, type ListColumn } from "./listColumns";

export function ListColumnsMenu({ columns, onChange }: { columns: readonly ListColumn[]; onChange: (columns: ListColumn[]) => void }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-11">
          {columns.length > 0 ? `Dates (${columns.length})` : "Dates"}
          <CaretDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="text-sm font-normal text-muted-foreground">Show on each case</DropdownMenuLabel>
        {LIST_COLUMNS.map(({ id, label }) => (
          <DropdownMenuCheckboxItem
            key={id}
            checked={columns.includes(id)}
            onCheckedChange={() => onChange(toggleListColumn(columns, id))}
            onSelect={(e) => e.preventDefault()}
            className="min-h-11 md:py-3"
          >
            {label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
