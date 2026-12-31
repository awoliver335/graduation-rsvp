import { memo, type ReactNode } from 'react'
import './rider-motion.css'

// Trace in the original 887-square print. The far arm disappears under the helmet
// and cape. Split it at the bracer and glove so the elbow and wrist can bend.
const arm = 'M150 -1H301V218L327 253L325 261L339 271L335 305Q356 295 372 293L377 306Q357 320 351 335L318 313L286 284L240 228L210 216H196V203H150Z'
// Follow the clear space between the paper layers, cutting only at the
// helmet rim, shoulder and rump. The horse's body and feet stay planted.
const plume = 'M302 8H691V254L655 285H513L481 213L469 200C451 167 406 161 376 185L302 165Z'
const cape = 'M465 290H636L706 231H885V509H694L649 479L616 471L543 481L465 468Z'
const tail = 'M546 484L616 474L665 490L718 515H861V730H640L579 656L567 562L546 530Z'
// The bit, rein and mane travel with the neck. The rein pivots at the saddle
// under the rider's near glove, independent of the sword in his far hand.
const neck = 'M20 205H195V217H209L239 230L301 302L334 333L341 404L326 410Q309 412 304 429L314 442L289 485Q236 535 111 506L20 453Z'
const glove = 'M304 429Q310 408 331 412L379 386Q407 379 414 412L387 424L340 436Q306 449 304 429Z'

export const Rider = memo(function Rider({ children }: { children?: ReactNode }) {
  return <div className="rider">
    <svg viewBox="0 0 887 887" focusable="false" aria-hidden="true">
      <defs>
        <image id="mounted-art" href={import.meta.env.BASE_URL + 'mounted-trojan-01.png'} width="887" height="887"
          onError={e => e.currentTarget.closest('.rider')?.setAttribute('hidden', '')}/>
        <clipPath id="body-cut">
          <path clipRule="evenodd" d={'M0 0H887V887H0Z' + arm + plume + cape + tail + neck + glove}/>
        </clipPath>
        <clipPath id="neck-cut"><path d={neck}/></clipPath>
        <clipPath id="glove-cut"><path d={glove}/></clipPath>
        <clipPath id="chest"><path d="M127 525Q126 480 151 438L246 414L286 487L260 521Z"/></clipPath>
        {/* Overlap the fixed print slightly behind each moving joint. */}
        <clipPath id="plume-cut">
          <path d={plume}/><path d="M375 166H469V209L375 192Z"/>
        </clipPath>
        <clipPath id="cape-cut">
          <path d={cape}/><rect x="458" y="305" width="14" height="151"/>
        </clipPath>
        <clipPath id="tail-cut">
          <path d={tail}/><rect x="537" y="490" width="15" height="34"/>
        </clipPath>
        <clipPath id="arm-cut"><path d={arm}/></clipPath>
        <clipPath id="sleeve"><path d="M291 274Q305 268 319 254L385 286V345H310Z"/></clipPath>
        <clipPath id="bracer"><path d="M264 234Q284 237 283 215L325 254Q306 277 288 280Z"/></clipPath>
        <clipPath id="blade"><path d="M150 -2H302V202L284 222Q282 242 260 237L191 211H150Z"/></clipPath>
        <path id="star" d="M0-24Q3-5 22 0Q4 3 0 24Q-4 4-22 0Q-3-4 0-24Z"/>
        {/* Build the paper edge from the assembled silhouette. Ignore soft shadows
            and the translucent ember glow before expanding the solid shapes. */}
        <filter id="paper-edge" filterUnits="userSpaceOnUse" x="-60" y="-150" width="1000" height="1100"
          colorInterpolationFilters="sRGB">
          <feComponentTransfer in="SourceAlpha">
            <feFuncA type="linear" slope="10" intercept="-8"/>
          </feComponentTransfer>
          <feGaussianBlur stdDeviation="10"/>
          <feComponentTransfer result="cut">
            <feFuncA type="linear" slope="8" intercept="-.5"/>
          </feComponentTransfer>
          <feFlood floodColor="#fff3cb"/>
          <feComposite in2="cut" operator="in"/>
          <feMerge>
            <feMergeNode/>
            <feMergeNode in="SourceGraphic"/>
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#paper-edge)">
        {/* The neck edge and round paper joints continue behind the moving cutouts. */}
        <path fill="#481417" d="M339 271L347 272L373 293L388 311L357 331L337 307L335 304Z"/>
        <g data-fx="shoulder">
          <path fill="#4c1019" d="M316 257L374 299L349 331Q324 316 293 276Z"/>
          <g clipPath="url(#arm-cut)">
            <use href="#mounted-art" clipPath="url(#sleeve)"/>
          </g>
          <g data-fx="elbow">
            <circle cx="307" cy="266" r="16" fill="#55141a"/>
            <g clipPath="url(#arm-cut)"><use href="#mounted-art" clipPath="url(#bracer)"/></g>
          </g>
        </g>
        <use className="horse-tail" href="#mounted-art" clipPath="url(#tail-cut)"/>
        <use className="trojan-cape" href="#mounted-art" clipPath="url(#cape-cut)"/>
        <use className="helmet-plume" href="#mounted-art" clipPath="url(#plume-cut)"/>
        {/* Tuck the shoulders and saddle behind the neck and the forearm. */}
        <g clipPath="url(#chest)"><use href="#mounted-art" y="-26"/></g>
        <path fill="#591720" d="M256 426L301 412L353 407L383 398L402 359L413 424L346 444L288 485Z"/>
        <use className="horse-neck" href="#mounted-art" clipPath="url(#neck-cut)"/>
        <use href="#mounted-art" clipPath="url(#body-cut)"/>
        <path fill="#d99332" d="M303 431Q322 423 336 419Q347 420 338 432L308 444Z"/>
        <circle fill="#f2bc57" cx="334" cy="426" r="6"/>
        <g className="petting-arm">
          <circle fill="#5c1721" cx="394" cy="398" r="21"/>
          <use href="#mounted-art" clipPath="url(#glove-cut)"/>
        </g>
        {/* The glove grips the sword throughout and passes in front of the plume. */}
        <g data-fx="wrist">
          <circle cx="266" cy="218" r="16" fill="#58101c"/>
          <use href="#mounted-art" clipPath="url(#blade)"/>
          <path data-fx="edge" opacity="0" d="M189 11L207 87L241 178L253 174Z" fill="#fff396"/>
          <g data-fx="tip" transform="translate(189 11)">
            <g data-fx="charge" opacity="0">
              <circle r="105" fill="url(#ember-halo)"/>
              <path fill="#df5109" d="M-17 14Q-24 3-10-17L-9-6Q-3-14-6-41Q25-10 17 10Q6 30-17 14Z"/>
              <circle r="16" fill="#ffbf12"/>
              <use href="#star" transform="scale(1.35)" fill="#fffdcc"/>
            </g>
          </g>
        </g>
      </g>
      <g fill="#efaa05"><use href="#star" x="66" y="155"/><use href="#star" x="855" y="100"/></g>
    </svg>
    {children}
  </div>
})
