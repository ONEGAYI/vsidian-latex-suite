import { cmd_symbols, greek } from '../upstream/conceal_maps.ts'
import { commandGroups, environments } from './katex-catalog.ts'

export type CatalogItem = {
  id: string
  name: string
  kind: 'command' | 'environment'
  category: string
  description: { en: string; zh: string }
  aliases: string[]
  icon?: string
  template: string
  inlineTemplate?: string
  example: string
  displayMode: boolean
}

const categories: Record<keyof typeof commandGroups, [string, string]> = {
  greek: ['Greek letter', '希腊字母'], arrow: ['Arrow', '箭头'], bin: ['Binary operator', '二元运算'],
  rel: ['Relation', '关系符'], symbol: ['Math symbol', '数学符号'], operator: ['Operator', '数学算子'],
  fraction: ['Fraction or radical', '分式与根式'], spacing: ['Spacing', '间距'], accent: ['Accent', '重音与修饰'],
  style: ['Font and style', '字体与样式'], delimiter: ['Delimiter', '定界符'], layout: ['Layout', '排版'],
  decoration: ['Decoration', '装饰与颜色'], environment: ['Environment', '环境'],
}
const labels: Record<string, [string, string, ...string[]]> = {
  frac: ['Fraction', '分数', '分式'], sqrt: ['Square root', '平方根', '根号','√'], sum: ['Summation', '求和','∑'],
  prod: ['Product', '连乘','∏'], int: ['Integral', '积分','∫'], lim: ['Limit', '极限'], infty: ['Infinity', '无穷大','∞'],
  partial: ['Partial derivative','偏导数'], nabla: ['Gradient','梯度'], times: ['Multiply','乘号'],
  leq: ['Less than or equal','小于等于'], geq: ['Greater than or equal','大于等于'],
  to: ['Right arrow','右箭头'], alpha: ['Alpha','阿尔法'], beta: ['Beta','贝塔'], gamma: ['Gamma','伽马'],
  pi: ['Pi','圆周率'], theta: ['Theta','西塔'], delta: ['Delta','德尔塔'], omega: ['Omega','欧米伽'],
  mathbb: ['Blackboard bold','双线体'], mathbf: ['Bold','粗体'], mathcal: ['Calligraphic','花体'],
  iint: ['Double integral','二重积分'], iiint: ['Triple integral','三重积分'], oint: ['Contour integral','曲线积分','围道积分'],
  binom: ['Binomial coefficient','二项式系数','组合数'], dfrac: ['Display fraction','行间分数'],
  tfrac: ['Text fraction','行内分数'], cdot: ['Multiplication dot','点乘'], div: ['Division','除号'],
  pm: ['Plus or minus','正负号'], mp: ['Minus or plus','负正号'], neq: ['Not equal','不等于'],
  approx: ['Approximately equal','约等于'], equiv: ['Equivalent','恒等于','等价'], propto: ['Proportional','正比'],
  in: ['Element of','属于'], notin: ['Not an element of','不属于'], forall: ['For all','任意','全称量词'],
  exists: ['There exists','存在'], cap: ['Intersection','交集'], cup: ['Union','并集'], subset: ['Subset','子集'],
  subseteq: ['Subset or equal','包含于'], emptyset: ['Empty set','空集'], setminus: ['Set difference','差集'],
  leftarrow: ['Left arrow','左箭头'], rightarrow: ['Right arrow','向右箭头'], leftrightarrow: ['Two-way arrow','双向箭头'],
  mapsto: ['Maps to','映射到'], Rightarrow: ['Implies','推出'], Leftrightarrow: ['If and only if','当且仅当'],
  uparrow: ['Up arrow','上箭头'], downarrow: ['Down arrow','下箭头'],
  langle: ['Left angle bracket','左尖括号'], rangle: ['Right angle bracket','右尖括号'],
  lbrace: ['Left brace','左花括号'], rbrace: ['Right brace','右花括号'], lfloor: ['Left floor','向下取整'],
  lceil: ['Left ceiling','向上取整'], vec: ['Vector','向量'], hat: ['Hat','帽子'], bar: ['Bar','横线'],
  overline: ['Overline','上划线'], underline: ['Underline','下划线'], overbrace: ['Overbrace','上花括号'],
  underbrace: ['Underbrace','下花括号'], dot: ['Dot accent','上点'], ddot: ['Double dot','双点'],
  text: ['Text in math','公式内文本'], boxed: ['Boxed equation','方框'], cancel: ['Cancel','删除线'],
  sin: ['Sine','正弦'], cos: ['Cosine','余弦'], tan: ['Tangent','正切'], log: ['Logarithm','对数'],
  ln: ['Natural logarithm','自然对数'], det: ['Determinant','行列式算子'], exp: ['Exponential','指数函数'],
  aligned: ['Aligned equations','对齐方程组','方程组'], align: ['Aligned display','多行对齐'],
  alignedat: ['Aligned equation columns','分列对齐'], equation: ['Numbered equation','带编号公式'],
  'equation*': ['Unnumbered equation','无编号公式'], split: ['Split equation','公式拆行'],
  array: ['Array','数组','表格'], subarray: ['Subarray','下标数组'], gathered: ['Gathered equations','多行居中'],
  matrix: ['Matrix','矩阵'], smallmatrix: ['Small matrix','小矩阵'], rcases: ['Right cases','右侧分段'],
  dcases: ['Display cases','行间分段'], pmatrix: ['Parenthesized matrix','圆括号矩阵'], bmatrix: ['Bracketed matrix','方括号矩阵'],
  Bmatrix: ['Brace matrix','花括号矩阵'], vmatrix: ['Determinant','行列式'], Vmatrix: ['Double bar matrix','双竖线矩阵'],
  cases: ['Piecewise function','分段函数'], CD: ['Commutative diagram','交换图'],
}

const greekNames: Record<string, string> = {
  alpha: '阿尔法', beta: '贝塔', gamma: '伽马', delta: '德尔塔', epsilon: '艾普西龙', zeta: '泽塔',
  eta: '伊塔', theta: '西塔', iota: '约塔', kappa: '卡帕', lambda: '拉姆达', mu: '缪',
  nu: '纽', xi: '克西', omicron: '奥密克戎', pi: '派', rho: '柔', sigma: '西格玛',
  tau: '陶', upsilon: '宇普西龙', phi: '斐', chi: '凯', psi: '普西', omega: '欧米伽',
}

function metadata(name: string, category: keyof typeof categories, env = false) {
  const [en, zh] = categories[category]
  const [english, chinese, ...aliases] = labels[name] ?? [en + ': ' + name, zh + '：' + name]
  if (category === 'greek') {
    const letter = name.replace(/^var/, '')
    const alias = greekNames[letter.toLowerCase()]
    if (alias) aliases.push(alias, (name.startsWith('var') ? '变体' : '') + (/^[A-Z]/.test(letter) ? '大写' : '小写') + alias)
  }
  const icon = env ? undefined : greek[name] ?? cmd_symbols[name]
  return { name, category, description: { en: english, zh: chinese }, icon,
    aliases: [...new Set([english, chinese, ...aliases, ...(icon ? [icon] : [])])] }
}

// Each pattern is both a snippet and an example recipe. Context-only controls get a
// separate minimal wrapper for rendering; it is never inserted into the editor.
function pattern(name: string, category: string): [string, string?] {
  const cmd = '\\' + name
  if (name === 'frac') return [cmd + '{$0}{$1}$2', '\\frac{a}{b}']
  if (/^[dtc]?frac$|^[dt]?binom$|^(overset|underset|stackrel)$/.test(name)) return [cmd + '{$0}{$1}$2']
  if (name === 'genfrac') return [cmd + '{}{}{}{}{$0}{$1}$2']
  if (name === 'above') return [cmd + '{1pt} $0', 'a\\above{1pt} b']
  if (/^(over|atop|choose|brace|brack)$/.test(name)) return [cmd + ' $0', '{a' + cmd + ' b}']
  if (/^(left|right|middle)$/.test(name)) return [cmd + ({left:'(', right:')', middle:'|'}[name]) + '$0', '\\left(x\\middle|y\\right)']
  if (/^[bB]igg?[lmr]?$/.test(name)) return [cmd + (name.endsWith('r') ? ')' : '(') + '$0']
  if (/^(hline|hdashline)$/.test(name)) return [cmd + ' $0', '\\begin{array}{c}' + cmd + ' x\\end{array}']
  if (/^(begin|end)$/.test(name)) return [cmd + '{$0}$1', '\\begin{matrix}x\\end{matrix}']
  if (/^(no)?limits$/.test(name)) return [cmd + '_{$0}^{$1}$2', '\\sum' + cmd + '_i^n']
  if (name === 'mathchoice') return [cmd + '{$0}{$1}{$2}{$3}$4']
  if (name === 'verb') return [cmd + '|$0|$1']
  if (name === 'rule') return [cmd + '{${0:1em}}{${1:1pt}}$2']
  if (name === 'raisebox') return [cmd + '{${0:1pt}}{$1}$2']
  if (/^(hspace|kern|hskip|mkern|mskip)$/.test(name)) return [cmd + '{${0:' + (name[0] === 'm' ? '2mu' : '1em') + '}}$1']
  if (name === 'not') return [cmd + ' $0', '\\not=']
  if (name === 'fcolorbox') return [cmd + '{${0:red}}{${1:white}}{$2}$3']
  if (/^(textcolor|colorbox|color)$/.test(name)) return [cmd + '{${0:red}}{$1}$2']
  if (['accent','style','layout','decoration'].includes(category) || (category === 'arrow' && name.startsWith('x'))
    || /^(sqrt|substack|mathop|operatorname(withlimits)?|p?mod|pod|tag|boxed|[bB]ra(ket)?|[kK]et|[sS]et|hphantom|[lrc]lap)$/.test(name)) {
    return [cmd + '{$0}$1']
  }
  return [cmd + '$0']
}

function command(name: string, category: keyof typeof categories): CatalogItem {
  const [template, explicit] = pattern(name, category)
  const example = explicit ?? template.replace(/\$\{\d+:([^}]*)\}/g, '$1').replace(/\$\d$/, '').replace(/\$\d/g, 'x')
  return { ...metadata(name, category), id: 'command:' + name, kind: 'command', template, example, displayMode: name === 'tag' }
}

function environment(name: string): CatalogItem {
  const param = /^(d?array|subarray)$/.test(name) ? (name === 'subarray' ? 'c' : 'cc') : /at\*?$/.test(name) ? '1' : ''
  const begin = '\\begin{' + name + '}'
  const end = '\\end{' + name + '}'
  const template = (gap: string) => begin + (param ? '{${0:' + param + '}}' + gap + '$1' : gap + '$0')
    + gap + end + (param ? '$2' : '$1')
  const body = name === 'CD' ? 'A @>>> B' : name.includes('matrix') || /^(d?array)$/.test(name) ? 'a&b\\\\c&d'
    : name.includes('cases') ? 'x&x>0\\\\0&x\\le0' : /align|split/.test(name) ? 'a&=b' : 'a=b'
  const item = metadata(name, 'environment', true)
  if (name.includes('matrix')) item.aliases.push('矩阵','matrix')
  if (name.includes('align')) item.aliases.push('对齐','align')
  return { ...item, id: 'environment:' + name, kind: 'environment', displayMode: true,
    template: template('\n'), inlineTemplate: template(' '), example: begin + (param ? '{' + param + '}' : '') + body + end }
}

export const completionCatalog: readonly CatalogItem[] = [
  ...(Object.keys(commandGroups) as (keyof typeof commandGroups)[]).flatMap(category =>
    commandGroups[category].trim().split(/\s+/).map(name => command(name, category))),
  ...environments.map(environment),
]
