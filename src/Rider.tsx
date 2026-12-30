import { memo } from 'react'

// Trace in the original 887-square print. The far arm disappears under the helmet
// and cape. Split it at the bracer and glove so the elbow and wrist can bend.
const arm = 'M150 -1H301V218L327 253L325 261L339 271L335 305Q356 295 372 293L377 306Q357 320 351 335L318 313L286 284L240 228L210 216H150Z'

export const Rider = memo(function Rider() {
  return <div className="rider" aria-hidden="true">
    <svg viewBox="0 0 887 887" focusable="false">
      <defs>
        <image id="mounted-art" href={import.meta.env.BASE_URL + 'mounted-trojan-01.png'} width="887" height="887"
          onError={e => e.currentTarget.closest('.rider')?.setAttribute('hidden', '')}/>
        <clipPath id="body-cut">
          <path clipRule="evenodd" d={'M0 0H887V887H0Z' + arm}/>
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
        <use href="#mounted-art" clipPath="url(#body-cut)"/>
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
  </div>
})
