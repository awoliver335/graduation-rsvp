// Hand-drawn scenery. Coordinates are shared with the actor and the cauldron.
const range = (length: number) => Array.from({length}, (_, i) => i)
const palms = [[-784, 68, 1.3], [-638, 152, .77], [-540, 55, 1.04], [-440, 194, .5],
  [-356, 137, .69], [-253, 182, .37], [258, 130, .54], [326, 66, .87], [442, 191, .54],
  [561, 103, .85], [678, 47, 1.23], [839, 138, .85]]
const heights = [23,38,26,43,33,57,96,70,49,118,62,82,102,54,63,45,32,53,38,41,20]

function SceneryDefs() {
  return <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stopColor="#235878"/><stop offset=".24" stopColor="#55a7b1"/>
      <stop offset=".42" stopColor="#ffcf79"/><stop offset=".61" stopColor="#ff813e"/><stop offset="1" stopColor="#c94324"/>
    </linearGradient>
    <linearGradient id="sun" x2="0" y2="1">
      <stop stopColor="#fff9be"/><stop offset=".5" stopColor="#ffda51"/><stop offset="1" stopColor="#fe7232"/>
    </linearGradient>
    <linearGradient id="facade" x2=".5" y2="1">
      <stop stopColor="#ffd287"/><stop offset=".7" stopColor="#df7540"/><stop offset="1" stopColor="#974035"/>
    </linearGradient>
    <radialGradient id="warmth">
      <stop stopColor="#fff4a0" stopOpacity=".95"/><stop offset=".52" stopColor="#ffad27" stopOpacity=".66"/>
      <stop offset="1" stopColor="#ff7e0d" stopOpacity="0"/>
    </radialGradient>
    <pattern id="dots" patternUnits="userSpaceOnUse" width="4" height="4" patternTransform="rotate(28)">
      <circle cx="1" cy="1" r=".82" fill="#341836" opacity=".32"/>
    </pattern>
    <path id="star" d="M0-11Q1-1 8 0Q1 1 0 11Q-1 1-8 0Q-1-1 0-11" fill="#fff0af"/>
    <path id="leaf" d="M0 0C13 -33 63 -48 99 -12L84 -20L89 -13L77 -22L80 -16L68 -24L74 -16L61 -24L65 -18L55 -23L58 -14L49 -22L52 -13L45 -19L45 -12L38 -18L40 -9L34 -16L34 -8L29 -14L27 -6L24 -10L22 -5L18 -8L13 -3Z"/>
    <g id="palm">
      <path d="M-5-3Q12 128-22 402L19 405Q-3 352 6 238Q21 102 2-4Z"/>
      <path d="M-2 23L8 29L0 28L8 39L0 36L12 76L2 71L10 98L5 94L6 150L13 163L4 160L3 183L10 191L2 190L0 243L10 252L0 248L-9 331L4 339L-12 338L-20 401H-28L-10 270Q13 110 -2 23Z"/>
      {[1,-1].map(sign => <g key={sign} transform={'scale('+ sign +' 1)'}>
        <use href="#leaf" transform="rotate(-39) scale(.94 .74)"/>
        <use href="#leaf" transform="rotate(1) scale(1.1 .96)"/>
        <use href="#leaf" transform="rotate(32) scale(.98 .92)"/>
        <use href="#leaf" transform="rotate(61) scale(.85 .86)"/>
        <use href="#leaf" transform="rotate(90) scale(.66 .78)"/>
      </g>)}
      <path d="M-21-8L-2 38L1 25L9 41L15 18L16 23L23 -7L-3 7L1 -36L-9 -23L-8 6Z"/>
    </g>
    <g id="cloud">
      <path fill="#ffe9b0" d="M0 21L68 16L112 6L157 9L193-2L218 0L258-16L278-12L309-21L345-13L363-2L430 10L584 21Z"/>
      <path fill="#ef8050" d="M103 21L227 11L260-6L280 3L320-8L340 5L369 6L431 18L505 21Z"/>
      <path fill="#ffeda3" d="M315 28L502 24L604 29Z"/>
    </g>
    <g id="arcade">
      <path d="M0 0H98V206H0Z" fill="url(#facade)"/>
      <path d="M0 4H98V18H0ZM0 26H98V32H0ZM2 40H6V196H2Z" fill="#b74930"/>
      <path d="M11 202V87a38 40 0 0 1 76 0V202" fill="#ffe494"/>
      <path d="M16 202V90a33 36 0 0 1 66 0V202Z" fill="#812a2c"/>
      <path d="M24 202V93a29 36 0 0 1 58 0V202Z" fill="#1b2437"/>
      <path d="M57 198V107Q57 78 78 73L82 85V198Z" fill="#9f3529"/>
      <path d="M66 174V110Q66 84 82 84V116L66 126Z" fill="#f18a42"/>
      <path d="M43 40H55L53 60H45Z" fill="#a73026"/>
      <path d="M11 85H25V92H11ZM76 85H87V92H76Z" fill="#da6737"/>
      <path d="M0 2H98M0 22H98M2 39V181" stroke="#ffe5a0" strokeWidth="3"/>
      <path d="M0 112H98V218H0Z" fill="url(#dots)"/>
    </g>
    <g id="tower">
      <path d="M-22 152L-9 0H9L22 152M-12 30H12L-15 57L17 88L-20 126M12 30L-15 57H15L-17 88H17L-20 126H20" fill="none" stroke="#202435" strokeWidth="4"/>
      <rect x="-47" y="-16" width="94" height="40" rx="2" fill="#192234"/>
      {range(15).map(i => <circle key={i} fill="#fff2b8" cx={i%5*17-34} cy={Math.floor(i/5)*12-8} r="4.7"/>)}
    </g>
  </defs>
}

export function Sky() {
  return <>
    <SceneryDefs />
    <g id="sunset">
      <rect x="-1150" width="2300" height="460" fill="url(#sky)"/>
      <path d="M-1150 0H1150V40L-1150 121Z" fill="url(#dots)" opacity=".4"/>
      <circle cx="-254" cy="192" r="151" fill="url(#warmth)" opacity=".55"/>
      <circle cx="-254" cy="192" r="99" fill="url(#sun)" stroke="#fff5bf" strokeWidth="2"/>
      {[[-418,48,.65],[-140,33,.7],[-22,72,.38],[88,44,.6],[176,89,.79],[463,49,.6],[602,116,.6],[-660,109,.5],[355,39,.4]].map(([x,y,s]) =>
        <use key={x} href="#star" transform={'translate('+x+' '+y+') scale('+s+')'}/>)}
      <g id="clouds">
        <use href="#cloud" className="drift" x="-930" y="79"/>
        <use href="#cloud" className="drift" x="83" y="83"/>
        <g transform="translate(-554 149) scale(.76 .56)"><use href="#cloud" className="drift slow"/></g>
        <g transform="translate(159 160) scale(1.3 .64)"><use href="#cloud" className="drift slow"/></g>
        <use href="#cloud" x="560" y="64" className="drift"/>
        <path fill="#ffdb83" d="M-960 175L-455 128L-334 141L-425 141L-384 146L-838 196ZM130 118L398 117L342 122L298 122L321 127ZM-201 179L-75 177L-140 184Z"/>
        <path fill="#ee6b32" d="M-570 205L-309 188L-188 198L-314 200L-241 204L-460 208ZM-435 223L-97 211L158 228L-404 235ZM134 193L553 190L269 198Z"/>
      </g>
      <path fill="#c14f35" d="M-1150 149L-706 169L-525 234L-450 215L-360 232L-244 249L-151 227L-46 253L122 213L179 237L374 195L463 202L655 146L723 173L849 116L1150 175V395H-1150Z"/>
      <path fill="#89323b" d="M-1150 266L-630 207L-386 278L-255 260L-66 286L132 250L205 264L312 221L396 244L661 177L769 201L988 128L1150 166V404H-1150Z"/>
      <g id="downtown" fill="#613041" transform="translate(209 287)">
        {heights.map((height,i) => <g key={i} transform={'translate('+i*15+' '+-height+')'}>
          <rect width="16" height={height+6} />
          <path d="M3 0V-6H10V0M7-6V-14" stroke="#613041" strokeWidth="2"/>
          {range(Math.floor(height/9)).map(n => <path key={n} d={'M2 '+(n*9+5)+'h3m3 0h5'} stroke="#fdac64" opacity={n%3 === 1 ? .65 : .18} strokeWidth="2"/>)}
        </g>)}
      </g>
      {[-1,1].map(s => <g key={s} transform={'scale('+s+' 1)'}>
        <path d="M177 300L632 255L1150 237V440H0Z" fill="#2b2337"/>
        <use href="#tower" transform="translate(475 159) rotate(-7) scale(.79)"/>
        <use href="#tower" transform="translate(845 133) rotate(-6) scale(.93)"/>
        {range(20).map(i => <use key={i} href="#palm" fill="#332338" transform={'translate('+(201+i*38)+' '+(251-45*Math.sin(i*1.9))+') scale('+(0.18+0.09*Math.cos(i*3))+')'}/>)}
      </g>)}
      <g id="palms">
        {palms.map(([x,y,s],i) => <g key={x} transform={'translate('+x+' '+y+') rotate('+(x<0 ? 6:-8)+') scale('+s+')'}>
          <use href="#palm" className={'sway'+(i%2 ? ' slow':'')} fill="#172639"/>
        </g>)}
      </g>
      <path fill="#1a2c3d" d="M-76 63q8-4 15 2q3-7 14-8q-9 4-13 12q-7-6-16-6M-43 53q7-2 13 2q4-6 10-6l-10 9ZM139 130q7-7 19-3q4-8 15-8q-11 4-14 12q-10-5-20-1"/>
    </g>
  </>
}

export function Stadium() {
  return <g id="stadium">
    <g id="flags">
      {[-1,1].flatMap(sign => range(8).map(i =>
        <g key={sign+'-'+i} transform={'translate('+(sign*(222+115*i))+' '+(260+15*i)+') scale('+(1-.06*i)+')'}>
          <path d="M0 0V-83" stroke="#2a2231" strokeWidth="3"/>
          <circle cy="-84" r="3" fill="#ffe387"/>
          <g className={'wave'+(i%2 ? ' slow':'')}>
            <path fill={i%2 ? '#fdb727' : '#ad1014'} d="M1-82C18-92 31-65 58-80L45-63L52-51C24-39 21-63 1-53Z"/>
            <path d="M1-79C20-87 28-65 54-76M1-58C24-68 29-44 48-54" fill="none" stroke={i%2 ? '#ab1414' : '#fdb727'} strokeWidth="3"/>
          </g>
        </g>
      ))}
    </g>
    <g id="arches">
      {[-1,1].map(s => <g key={s} transform={'matrix('+s+' .136 0 1 '+(s*156)+' 246)'}>
        {range(11).map(i => <use href="#arcade" key={i} x={i*98}/>)}
        <path d="M0 10H1078M0 36H1078" stroke="#85272a" strokeWidth="2"/>
      </g>)}
      <path fill="#441f2f" d="M-210 232H210L224 447H-224Z"/>
      <path fill="url(#facade)" d="M-196 226H196V454H-196Z"/>
      <path fill="#ffd287" d="M-174 242H174V433H-174Z"/>
      <path fill="#ec8143" d="M-165 254H165V441H-165Z"/>
      <path fill="#8e302b" d="M-190 246H190V257H-190ZM-180 271H180V278H-180ZM-198 364H198V441H-198Z"/>
      <path d="M-202 242H202M-180 266H180" stroke="#ffedac" strokeWidth="6"/>
      {[-1,1].map(s => <g key={s} transform={'scale('+s+' 1)'}>
        <path d="M108 260H153V440H108Z" fill="#ffcd74"/>
        <path d="M113 285V427M126 285V427M139 285V427M164 281V390M184 282V403" stroke="#b04b33" strokeWidth="6"/>
        <path d="M100 282H160V291H100ZM104 299H156V306H104Z" fill="#853032"/>
        <path fill="#b70d19" d="M111 302H150V368L131 384L111 368Z"/>
        <path fill="#ffd04a" d="M111 308H150V313H111ZM131 323L135 334L147 334L137 341L141 352L131 346L121 352L125 341L115 334L127 334ZM111 361L131 375L150 361V367L131 381L111 367Z"/>
      </g>)}
      <path d="M-107 447V388A107 105 0 0 1 107 388V447Z" fill="#ffdc8a"/>
      <path d="M-97 447V388A97 94 0 0 1 97 388V447Z" fill="#91332b"/>
      <path d="M-84 447V391A88 89 0 0 1 92 391V447Z" fill="#242339"/>
      <path d="M-56 453V395Q-56 311 50 320Q92 351 92 396V453Z" fill="#b94128"/>
      <path d="M-42 458V400Q-39 322 62 330Q91 353 92 396V454Z" fill="#ff9b46"/>
      {range(19).map(i => <path key={i} d="M-1 279L0 292" stroke="#db7736" strokeWidth="2" transform={'rotate('+(i-9)*9+' 0 389)'} />)}
      <path fill="#983329" d="M-12 275H12L8 309H-8Z"/>
      <path fill="#471d2a" d="M-212 217H212V231H193V239H-193V231H-212Z"/>
      <path d="M-212 219H212M-202 232H202" stroke="#ffe097" strokeWidth="5"/>
      <path d="M-202 225H202" stroke="#b75133" strokeWidth="4"/>
      <path d="M-640 393H640V452H-640Z" fill="url(#dots)"/>
    </g>
    <ellipse data-fx="reflection" cx="14" cy="247" rx="365" ry="155" fill="url(#warmth)" opacity="0"/>
    <g id="stadium-lights">
      {[-1,1].map(sign => range(9).map(i => <g key={sign*i+sign} transform={'translate('+(sign*(210+i*98))+' '+(268+i*13.33)+')'}>
        <circle r="4.4" fill="#672735"/>
        <g className="bulb" style={{ animationDelay: i*45+'ms' }}>
          <circle r="21" fill="url(#warmth)"/>
          <circle r="4.2" fill="#fff7bb"/>
        </g>
      </g>))}
    </g>
    <g id="foreground" fill="#142133">
      {[-1,1].map(s => <g key={s} transform={'scale('+s+' 1)'}>
        <path d="M0 455L180 417L260 437L318 407L382 415L468 379L514 383L582 364L646 379L703 362L736 371L780 348L860 380L1150 343V460H0Z"/>
        {range(25).map(i => <circle key={i} cx={i*38+209} cy={456-3.5*i-16*Math.sin(i*1.6)} r={28+10*Math.sin(i*1.5)} />)}
        <use href="#palm" transform="translate(408 347) scale(.47)"/>
        <use href="#palm" transform="translate(634 277) rotate(-10) scale(.65)"/>
        <use href="#palm" transform="translate(773 213) rotate(-8) scale(.95)"/>
      </g>)}
    </g>
  </g>
}
