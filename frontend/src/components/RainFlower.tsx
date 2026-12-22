import { memo, type CSSProperties } from 'react'
import back from '../assets/press-back.webp'
import heart from '../assets/press-heart.webp'
import front from '../assets/press-front.webp'

// Keep the sloping rings of the writing desk. Each successive impression
// sits a little off centre, like the rings in a drop on absorbent paper.
const rings = Array.from({ length: 9 }, (_, i) => ({
  rx: 19 + 24 * i, ry: 6 + i * 8.2, cx: 267 - i * .8, cy: 464 + i * .5,
}))

export const RainFlower = memo(function RainFlower() {
  return <svg className="folio-print" viewBox="0 0 536 582" fill="none" aria-hidden="true" focusable="false">
    <g transform="rotate(-14 267 464)" stroke="currentColor">
      {rings.map((ring, index) =>
        <ellipse className="print-ring" key={index} {...ring} strokeWidth={1.12 - index * .05}
          opacity={.9 - index * .071} style={{ '--ring': index } as CSSProperties} />)}
    </g>

    <g className="print-rain" stroke="currentColor" strokeWidth="1" strokeLinecap="round">
      <path d="M88 296v67m354-244v112M402 276v32" opacity=".48" />
      <circle cx="88" cy="363" r="2.2" fill="currentColor" />
      <circle cx="442" cy="231" r="3" fill="var(--coral)" stroke="none" />
      <circle cx="402" cy="309" r="1.5" fill="currentColor" />
    </g>

    <g className="print-stalk">
      <path className="print-stem" pathLength="1" stroke="currentColor" strokeWidth="3.8" strokeLinecap="round"
        d="M267 464C302 400 317 354 291 313S252 252 248 228" />
      <g className="print-leaf print-left">
        <path fill="currentColor" d="M298 392C272 355 239 337 208 339C170 341 147 331 119 312C160 389 230 354 266 379C278 382 291 392 295 399Z" />
        <path d="M290 387C241 339 194 375 133 326" stroke="var(--canvas)" strokeWidth="1.3" />
      </g>
      <g className="print-leaf print-right">
        <path fill="currentColor" d="M301 369C307 274 373 296 389 221C402 302 333 313 310 354L302 376Z" />
        <path d="M305 361C332 296 376 297 388 240" stroke="var(--canvas)" strokeWidth="1.2" />
      </g>
    </g>

    <g transform="translate(36 20) rotate(-14 195 166)">
      <g className="print-flower">
        <image className="print-petal print-back" href={back} width="396" height="290" />
        <image className="print-petal print-heart" href={heart} width="396" height="290" />
        <image className="print-petal print-front" href={front} width="396" height="290" />
      </g>
    </g>
    <circle className="print-drop" cx="267" cy="464" r="6.7" fill="var(--coral)" />
  </svg>
})
