export type CanvasPreferences = { isDarkMode: boolean; dockPosition: 'bottom' | 'left' | 'right' | 'top' };
export const preferencesKey='linear-canvas:appearance';
export function readPreferences(storage: Pick<Storage,'getItem'>, systemDark: boolean): CanvasPreferences {
  let saved: Partial<CanvasPreferences> = {};
  try { saved=JSON.parse(storage.getItem(preferencesKey) || '{}') ?? {}; } catch {}
  return {
    isDarkMode:typeof saved.isDarkMode==='boolean'?saved.isDarkMode:systemDark,
    dockPosition:['bottom','left','right','top'].includes(saved.dockPosition ?? '')?saved.dockPosition!:'bottom',
  };
}
