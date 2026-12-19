// Public math control words grouped from KaTeX 0.16.47 (symbols.math, functions, macros).
// Keep host-only, definition and parser helpers out of the completion menu.
export const commandGroups = {
  rel: `
    models Bumpeq Doteq Eqcolon Eqqcolon Join Subset Supset Vdash Vvdash approx approxcolon approxcoloncolon
    approxeq asymp backepsilon backsim backsimeq because between blacktriangleleft blacktriangleright bowtie
    bumpeq circeq colon colonapprox coloncolon coloncolonapprox coloncolonequals coloncolonminus
    coloncolonsim coloneq coloneqq colonequals colonminus colonsim cong curlyeqprec curlyeqsucc dashv
    dblcolon doteq doteqdot eqcirc eqcolon eqqcolon eqsim eqslantgtr eqslantless equalscolon equalscoloncolon
    equiv fallingdotseq frown ge geq geqq geqslant gg ggg gggtr gnapprox gneq gneqq gnsim gt gtrapprox
    gtreqless gtreqqless gtrless gtrsim gvertneqq imageof in isin le leq leqq leqslant lessapprox lesseqgtr
    lesseqqgtr lessgtr lesssim ll lll llless lnapprox lneq lneqq lnsim lt lvertneqq mid minuscolon
    minuscoloncolon multimap nVDash nVdash ncong ne neg neq nexists ngeq ngeqq ngeqslant ngtr ni nleq nleqq
    nleqslant nless nmid not notin notni nparallel nprec npreceq nshortmid nshortparallel nsim nsubseteq
    nsubseteqq nsucc nsucceq nsupseteq nsupseteqq ntriangleleft ntrianglelefteq ntriangleright
    ntrianglerighteq nvDash nvdash ordinarycolon origof owns parallel perp pitchfork prec precapprox
    preccurlyeq preceq precnapprox precneqq precnsim precsim propto restriction risingdotseq shortmid
    shortparallel sim simcolon simcoloncolon simeq smallfrown smallsmile smile sqsubset sqsubseteq sqsupset
    sqsupseteq sub sube subset subseteq subseteqq subsetneq subsetneqq succ succapprox succcurlyeq
    succeq succnapprox succneqq succnsim succsim supe supset supseteq supseteqq supsetneq supsetneqq
    therefore thickapprox thicksim trianglelefteq triangleq trianglerighteq vDash varpropto varsubsetneq
    varsubsetneqq varsupsetneq varsupsetneqq vartriangle vartriangleleft vartriangleright vcentcolon
    vdash`,
  arrow: `
    Darr Downarrow Harr Larr Leftarrow Leftrightarrow Lleftarrow Longleftarrow Longleftrightarrow
    Longrightarrow Lrarr Lsh Rarr Rightarrow Rrightarrow Rsh Uarr Uparrow Updownarrow circlearrowleft
    circlearrowright curvearrowleft curvearrowright dArr darr dashleftarrow dashrightarrow downarrow
    downdownarrows downharpoonleft downharpoonright gets hArr harr hookleftarrow hookrightarrow iff impliedby
    implies lArr larr leadsto leftarrow leftarrowtail leftharpoondown leftharpoonup leftleftarrows
    leftrightarrow leftrightarrows leftrightharpoons leftrightsquigarrow longleftarrow longleftrightarrow
    longmapsto longrightarrow looparrowleft looparrowright lrArr lrarr mapsto nLeftarrow nLeftrightarrow
    nRightarrow nearrow nleftarrow nleftrightarrow nrightarrow nwarrow rArr rarr rightarrow rightarrowtail
    rightharpoondown rightharpoonup rightleftarrows rightleftharpoons rightrightarrows rightsquigarrow
    searrow swarrow to twoheadleftarrow twoheadrightarrow uArr uarr uparrow updownarrow upharpoonleft
    upharpoonright upuparrows xLeftarrow xLeftrightarrow xRightarrow xhookleftarrow xhookrightarrow
    xleftarrow xleftequilibrium xleftharpoondown xleftharpoonup xleftrightarrow xleftrightharpoons xlongequal
    xmapsto xrightarrow xrightequilibrium xrightharpoondown xrightharpoonup xrightleftarrows
    xrightleftharpoons xtofrom xtwoheadleftarrow xtwoheadrightarrow`,
  operator: `
    Pr arccos arcctg arcsin arctan arctg arg argmax argmin bigcap bigcup bigodot bigoplus bigotimes bigsqcup
    biguplus bigvee bigwedge bmod ch coprod cos cosec cosh cot cotg coth csc ctg cth deg det dim exp gcd hom
    iiint iint inf injlim int intop ker lg lim liminf limits limsup ln log mathop max min mod nabla
    nolimits oiiint oiint oint operatorname operatornamewithlimits partial plim pmod pod prod projlim sec sh
    sin sinh smallint sum sup tan tanh tg th varinjlim varliminf varlimsup varprojlim`,
  symbol: `
    AA Bbbk Box Bra Braket Colonapprox Coloneq Coloneqq Colonsim Complex Dagger Diamond Finv Game Im KaTeX
    Ket LaTeX N P R Re Reals S Set TeX Z aa alef alefsym aleph angle angln backprime beth bigstar
    blacklozenge blacksquare blacktriangle blacktriangledown bot boxed bra braket bull cdotp cdots checkmark
    circledR circledS clap clubs clubsuit cnums complement copyright dag daleth ddag ddots degree diagdown
    diagup diamonds diamondsuit dots dotsb dotsc dotsi dotsm dotso dotsx ell empty emptyset eth exist exists
    flat forall gimel hbar hearts heartsuit hphantom hslash image imath infin infty jmath ket ldotp ldots
    llap lnot lozenge lq lrcorner maltese mathellipsis mathsterling mathstrut measuredangle mho minuso
    natnums natural plusmn pounds prime ratio real reals rlap rq sdot sect set sharp spades
    spadesuit sphericalangle square surd tag textcopyright textregistered thetasym top triangle triangledown
    ulcorner urcorner varnothing varvdots vdots weierp wp yen`,
  greek: `
    Alpha Beta Chi Delta Epsilon Eta Gamma Iota Kappa Lambda Mu Nu Omega Omicron Phi Pi Psi Rho Sigma Tau
    Theta Upsilon Xi Zeta alpha beta chi delta digamma epsilon eta gamma iota kappa lambda mu nu omega
    omicron phi pi psi rho sigma tau theta upsilon varDelta varGamma varLambda varOmega varPhi varPi varPsi
    varSigma varTheta varUpsilon varXi varepsilon varkappa varphi varpi varrho varsigma vartheta xi
    zeta`,
  delimiter: `
    Big Bigg Biggl Biggm Biggr Bigl Bigm Bigr Vert backslash big bigg biggl biggm biggr bigl bigm bigr lBrace
    lVert lang langle lbrace lbrack lceil left lfloor lgroup llbracket llcorner lmoustache lparen lvert
    middle rBrace rVert rang rangle rbrace rbrack rceil rfloor rgroup right rmoustache rparen rrbracket rvert
    vert`,
  bin: `
    And Cap Cup amalg ast barwedge bigcirc bigtriangledown bigtriangleup boxdot boxminus boxplus boxtimes
    bullet cap cdot centerdot circ circledast circledcirc circleddash cup curlyvee curlywedge dagger ddagger
    diamond div divideontimes dotplus doublebarwedge doublecap doublecup gtrdot intercal land leftthreetimes
    lessdot lhd lor ltimes mp odot ominus oplus oslash otimes pm rhd rightthreetimes rtimes setminus
    smallsetminus sqcap sqcup star times triangleleft triangleright unlhd unrhd uplus vee veebar wedge
    wr`,
  spacing: `
    allowbreak enskip enspace hskip hspace kern medspace mkern mskip negmedspace negthickspace negthinspace
    newline nobreak nobreakspace qquad quad space thickspace thinspace`,
  accent: `
    H Overrightarrow acute bar breve c check ddddot dddot ddot dot grave hat mathring overbrace overbracket
    overgroup overleftarrow overleftharpoon overleftrightarrow overline overlinesegment overrightarrow
    overrightharpoon overset r stackrel textcircled tilde u underbar underbrace underbracket undergroup
    underleftarrow underleftrightarrow underline underlinesegment underrightarrow underset utilde v vec
    widecheck widehat widetilde`,
  decoration: `
    angl bcancel blue blueA blueB blueC blueD blueE cancel color colorbox fbox fcolorbox goldA goldB goldC
    goldD goldE gray grayA grayB grayC grayD grayE grayF grayG grayH grayI green greenA greenB greenC greenD
    greenE kaBlue kaGreen maroonA maroonB maroonC maroonD maroonE mintA mintB mintC orange phase pink purple
    purpleA purpleB purpleC purpleD purpleE red redA redB redC redD redE sout tealA tealB tealC tealD tealE
    textcolor xcancel`,
  layout: `
    substack hbox mathbin mathchoice mathclap mathclose mathinner mathllap mathopen mathord mathpunct mathrel mathrlap
    phantom raisebox rule smash vcenter verb vphantom`,
  style: `
    Bbb Huge LARGE Large bf bm bold boldsymbol cal displaystyle emph footnotesize frak hdashline hline huge
    it large mathbb mathbf mathcal mathfrak mathit mathnormal mathrm mathscr mathsf mathsfit mathtt
    normalsize pmb rm scriptscriptstyle scriptsize scriptstyle sf sixptsize small text textbf textit textmd
    textnormal textrm textsf textstyle texttt textup tiny tt`,
  environment: `
    begin end`,
  fraction: `
    above atop binom brace brack cfrac choose dbinom dfrac frac genfrac over sqrt tbinom tfrac`,
}
export const environments = `
  Bmatrix Bmatrix* CD Vmatrix Vmatrix* align align* alignat alignat* aligned alignedat array bmatrix
    bmatrix* cases darray dcases drcases equation equation* gather gather* gathered matrix matrix* pmatrix
    pmatrix* rcases smallmatrix split subarray vmatrix vmatrix*`.trim().split(/\s+/)

const protectionOnly = 'nonumber notag noexpand expandafter TextOrMath char newcommand renewcommand providecommand message errmessage show bgroup egroup DOTSI DOTSB DOTSX tmspace global long def gdef edef xdef let futurelet relax href url htmlClass htmlId htmlStyle htmlData includegraphics'.split(' ')
export const KaTeXKnownControlWords = [...Object.values(commandGroups).flatMap(group => group.trim().split(/\s+/)),
  ...protectionOnly].map(name => '\\' + name)
