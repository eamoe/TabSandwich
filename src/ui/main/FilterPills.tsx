import { useLayoutEffect, useRef } from "preact/hooks";
import { Icon } from "../Icon";
import { categoryLabel, strings } from "../strings";
import { ALL, ARCHIVED, OUTDATED, type FilterOption } from "./listModel";
import controls from "../controls.module.css";
import styles from "./FilterPills.module.css";

export function FilterPills(props: {
    options: FilterOption[];
    active: string;
    colorOf: (category: string) => string;
    onSelect: (key: string) => void;
}) {
    // The picked pill is always in view, however it was picked ("Search the archive" picks the last
    // one), and so is a pill reached with Tab, its focus ring included: Chrome stops once part of it shows.
    const row = useRef<HTMLDivElement>(null);
    // `ring`: room kept for the focus ring (2px wide, 2px out).
    const bringIntoView = (pill: HTMLElement | null | undefined, ring = 0) => {
        if (!pill || !row.current) return;
        const { left, right } = pill.getBoundingClientRect();
        const box = row.current.getBoundingClientRect();
        if (left - ring < box.left || right + ring > box.right) row.current.scrollLeft += left - ring < box.left ? left - box.left - 12 : right - box.right + 12;
    };
    useLayoutEffect(() => bringIntoView(row.current?.querySelector<HTMLElement>('[aria-pressed="true"]')), [props.active]);
    return (
        <div ref={row} class={styles.pills} role="group" aria-label={strings.filterLabel}>
            {props.options.map((o) => {
                const isCategory = o.key !== ALL && o.key !== OUTDATED && o.key !== ARCHIVED;
                const label = o.key === ALL ? strings.all : o.key === OUTDATED ? strings.outdated : o.key === ARCHIVED ? strings.archived : categoryLabel(o.key);
                return (
                    <button
                        key={o.key}
                        type="button"
                        class={styles.pill}
                        aria-label={o.key === OUTDATED ? strings.outdatedPill(o.count) : o.key === ARCHIVED ? strings.archivedPill(o.count) : label}
                        aria-pressed={o.key === props.active}
                        onClick={() => props.onSelect(o.key)}
                        onFocus={(e) => e.currentTarget.matches(":focus-visible") && bringIntoView(e.currentTarget, 4)}
                    >
                        {isCategory && <span class={controls.dot} style={{ background: props.colorOf(o.key) }} />}
                        {o.key === OUTDATED && <Icon name="moon" size={12} />}
                        {o.key === ARCHIVED && <Icon name="archive" size={12} />}
                        <span>{label}</span>
                        <span class={styles.count} aria-hidden="true">
                            {o.count}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

export function StorageWarning(props: { pct: number; onSeeStorage: () => void }) {
    return (
        <div class={styles.warning} role="status">
            <Icon name="warning" size={14} />
            <span>{strings.storageNearlyFull(Math.round(props.pct))}</span>
            <button type="button" class={styles.warningLink} onClick={props.onSeeStorage}>
                {strings.seeStorage}
            </button>
        </div>
    );
}
