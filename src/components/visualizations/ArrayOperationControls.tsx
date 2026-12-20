import { useId, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ARRAY_OPERATION_OPTIONS,
  traceArrayOperation,
} from "@/lib/visualizations/array-operations";
import { TraceInputError } from "@/lib/visualizations/trace-steps";
import type { TraceInput } from "@/lib/visualizations/types";

export function ArrayOperationControls({
  defaultText,
  initialTrace,
  atEnd,
  hasRun,
  onRun,
  onRestore,
}: {
  defaultText: string;
  initialTrace?: string;
  atEnd: boolean;
  hasRun: boolean;
  onRun: (input: TraceInput, text: string) => void;
  onRestore: () => void;
}) {
  const id = useId();
  const [defaultValues, , defaultIndex, defaultValue] = defaultText.split(" | ");
  const [initialValues, initialOperation, first, second] = (initialTrace ?? defaultText)
    .split("|")
    .map((part) => part.trim());
  const initialOptions = ARRAY_OPERATION_OPTIONS.find(({ id }) => id === initialOperation);
  const [values, setValues] = useState(initialValues);
  const [operationId, setOperationId] = useState(initialOptions?.id ?? "insert");
  const [index, setIndex] = useState(initialOptions?.index ? (first ?? "") : defaultIndex);
  const [value, setValue] = useState(
    initialOptions?.value ? ((initialOptions.index ? second : first) ?? "") : defaultValue,
  );
  const [secondIndex, setSecondIndex] = useState(
    initialOperation === "swap" ? (second ?? "") : "0",
  );
  const [error, setError] = useState("");
  const [result, setResult] = useState<string | null>(() =>
    initialTrace === undefined ? null : traceArrayOperation(initialTrace).values.join(", "),
  );
  const operation = ARRAY_OPERATION_OPTIONS.find(({ id }) => id === operationId)!;

  function run() {
    const first = operation.index ? index : operation.value ? value : "";
    const second =
      operation.id === "swap" ? secondIndex : operation.index && operation.value ? value : "";
    try {
      const text = [values, operation.id, first, second].join(" | ");
      const parsed = traceArrayOperation(text);
      onRun({ steps: parsed.steps }, parsed.inputText);
      setResult(parsed.values.join(", "));
      setError("");
    } catch (err) {
      if (!(err instanceof TraceInputError)) throw err;
      setError(err.message);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        run();
      }}
      className="space-y-3 rounded-xl border border-border/70 bg-card p-3 sm:p-4"
    >
      <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold">Array operations</legend>
        <div className="flex flex-wrap gap-1.5">
          {ARRAY_OPERATION_OPTIONS.map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={id === operationId ? "default" : "outline"}
              aria-pressed={id === operationId}
              onClick={() => {
                setOperationId(id);
                setError("");
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-44 flex-1 gap-1 text-xs font-medium">
          Array values
          <Input
            value={values}
            onChange={(event) => setValues(event.target.value)}
            maxLength={80}
            placeholder="Empty array"
            className="font-mono"
          />
        </label>
        {operation.index && (
          <label className="grid w-24 gap-1 text-xs font-medium">
            {operation.id === "swap" ? "First index" : "Index"}
            <Input
              type="number"
              step="1"
              value={index}
              onChange={(event) => setIndex(event.target.value)}
            />
          </label>
        )}
        {operation.id === "swap" && (
          <label className="grid w-24 gap-1 text-xs font-medium">
            Second index
            <Input
              type="number"
              step="1"
              value={secondIndex}
              onChange={(event) => setSecondIndex(event.target.value)}
            />
          </label>
        )}
        {operation.value && (
          <label className="grid w-24 gap-1 text-xs font-medium">
            {operation.id === "search" ? "Target" : "Value"}
            <Input
              type="number"
              step="1"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
        )}
        <Button type="submit" aria-describedby={id}>
          Trace {operation.label.toLowerCase()} <ArrowRight aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!atEnd || !hasRun || result === null}
          onClick={() => {
            setValues(result ?? "");
            setError("");
          }}
        >
          Use result
        </Button>
        <Button
          type="button"
          variant="ghost"
          aria-label="Restore default array"
          onClick={() => {
            setValues(defaultValues);
            setOperationId("insert");
            setIndex(defaultIndex);
            setValue(defaultValue);
            setSecondIndex("0");
            setResult(null);
            setError("");
            onRestore();
          }}
        >
          <RotateCcw aria-hidden="true" />
        </Button>
      </div>
      <p id={id} className="text-xs text-muted-foreground">
        Enter up to 12 comma-separated integers. Indices start at 0.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
