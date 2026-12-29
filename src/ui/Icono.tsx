const svgs = import.meta.glob<string>(
  '/node_modules/@material-symbols/svg-400/outlined/{smart_toy,keyboard_arrow_down,check_circle,search,star_shine,notifications,dark_mode,light_mode,dashboard,desktop_windows,receipt_long,account_balance,analytics,groups,psychology,apps,sync,verified,warning,bolt,open_in_full,public,pause,play_arrow,pan_tool,lock,fact_check,send,wand_stars,upload_file,done_all,payments,download,calculate,point_of_sale,mic,save,key,rule,close,delete,add,undo,history,restart_alt,info,error,print,arrow_selector_tool,center_focus_strong,schedule,open_in_new,block,arrow_back,arrow_forward,refresh,speed,link,data_object,find_in_page}.svg',
  { query: '?raw', import: 'default', eager: true },
)
const por = Object.fromEntries(Object.entries(svgs).map(([k, v]) => [k.split('/').at(-1)!.replace('.svg', ''), v]))

export function Icono({ n, className = '' }: { n: string; className?: string }) {
  return <span className={`icono ${className}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: por[n] ?? '' }} />
}
