import { Icon } from "@/components/icons";

/** The one search box: plate, mobile, name or VIN. A plain GET form, so it works before JS loads. */
export function LookupBox({ defaultValue = "", autoFocus = false }: { defaultValue?: string; autoFocus?: boolean }) {
  return (
    <form action="/vehicles" role="search" className="flex gap-2">
      <label htmlFor="lookup-q" className="sr-only">Plate, mobile number, name or VIN</label>
      <div className="relative flex-1">
        <Icon name="search" size={20} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted" />
        <input
          id="lookup-q"
          name="q"
          type="search"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="search"
          placeholder="Plate, mobile, name or VIN"
          className="field pl-11 text-lg"
        />
      </div>
      <button className="btn-primary">Search</button>
    </form>
  );
}
