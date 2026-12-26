export type Sky = 'day' | 'night'

const CHOICE_KEY = 'exocortex_sky'

/** The app is light by day and indigo from 7 in the evening to 6 in the morning. */
export const skyAt = (hour: number): Sky => (hour >= 19 || hour < 6 ? 'night' : 'day')

/** The look a person chose, or the one that suits the hour. */
export const skyFor = (choice: string | null, hour: number): Sky => (choice === 'day' || choice === 'night' ? choice : skyAt(hour))

export function skyChoice(): Sky | null {
  try {
    const choice = localStorage.getItem(CHOICE_KEY)
    return choice === 'day' || choice === 'night' ? choice : null
  } catch {
    return null
  }
}

export function paintSky(): void {
  document.documentElement.dataset.sky = skyFor(skyChoice(), new Date().getHours())
}

/** Keeps one look all day, or follows the clock again when given null. */
export function chooseSky(choice: Sky | null): void {
  if (choice) localStorage.setItem(CHOICE_KEY, choice)
  else localStorage.removeItem(CHOICE_KEY)
  paintSky()
}

/** Runs before the first paint, so nobody opening the app at night is met by a bright flash. */
export const SKY_SCRIPT = `var h=new Date().getHours(),c=null;try{c=localStorage.getItem('${CHOICE_KEY}')}catch(e){}document.documentElement.dataset.sky=c==='day'||c==='night'?c:h>=19||h<6?'night':'day'`
