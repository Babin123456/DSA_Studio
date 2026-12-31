import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FILTER_KEYS,
  PROBLEM_FILTERS,
  filterOptions,
  type ProblemFilterValues,
} from "@/lib/problem-filters";

export function ProblemFilters({
  filters,
  onChange,
  includeUnverified = false,
}: {
  filters: ProblemFilterValues;
  onChange: (update: ProblemFilterValues) => void;
  includeUnverified?: boolean;
}) {
  return FILTER_KEYS.map((key) => {
    const { label, all } = PROBLEM_FILTERS[key];
    return (
      <Select
        key={key}
        value={filters[key] ?? "all"}
        onValueChange={(value) => onChange({ [key]: value === "all" ? undefined : value })}
      >
        <SelectTrigger
          aria-label={label}
          className="h-[var(--ctrl-md)] w-[calc(50%-0.25rem)] sm:w-[clamp(9.5rem,12vw,13rem)] bg-card text-fluid-sm"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-[min(15rem,var(--radix-select-content-available-height))] max-w-[calc(100vw-2rem)]">
          <SelectItem value="all">{all}</SelectItem>
          {filterOptions(key, includeUnverified).map(([value, text]) => (
            <SelectItem key={value} value={value}>
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  });
}
