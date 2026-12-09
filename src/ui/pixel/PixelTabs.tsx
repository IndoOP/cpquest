export interface PixelTabItem<T extends string> {
  id: T;
  label: string;
  badge?: string | number;
}

interface PixelTabsProps<T extends string> {
  tabs: PixelTabItem<T>[];
  active: T;
  onChange: (id: T) => void;
}

export function PixelTabs<T extends string>({
  tabs,
  active,
  onChange,
}: PixelTabsProps<T>) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label="Primary navigation">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`pixel-btn px-3 py-2 text-[10px] ${
              isActive ? 'text-[#5dff8f]' : 'text-[#9398b8]'
            }`}
            style={{
              ['--btn-bg' as string]: isActive ? '#1e2c30' : '#171a2b',
              ['--b' as string]: isActive ? '#5dff8f' : '#2e3354',
            }}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span className="border border-current px-1 text-[9px]">
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
