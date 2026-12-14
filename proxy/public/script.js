// Slow Money landing: the wait demo and the hero screen carousel.
;(function () {
  'use strict'

  // ---- Wait demo ----
  const WAIT_S = 10
  const TICKS = 36
  const root = document.querySelector('[data-demo]')
  if (root) {
    const svg = root.querySelector('svg')
    const label = root.querySelector('[data-dial-label]')
    const time = root.querySelector('[data-dial-time]')
    const panel = root.querySelector('.demo-panel')
    const title = root.querySelector('[data-demo-title]')
    const body = root.querySelector('[data-demo-body]')
    const actions = root.querySelector('[data-actions]')
    const toast = root.querySelector('[data-toast]')
    const css = getComputedStyle(document.documentElement)
    const color = (name) => css.getPropertyValue(name).trim()

    const ticks = []
    for (let i = 0; i < TICKS; i++) {
      const a = (i / TICKS) * Math.PI * 2 - Math.PI / 2
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
      line.setAttribute('x1', String(60 + Math.cos(a) * 44))
      line.setAttribute('y1', String(60 + Math.sin(a) * 44))
      line.setAttribute('x2', String(60 + Math.cos(a) * 55))
      line.setAttribute('y2', String(60 + Math.sin(a) * 55))
      line.setAttribute('stroke-width', '3')
      line.setAttribute('stroke-linecap', 'round')
      svg.appendChild(line)
      ticks.push(line)
    }

    let timer = null
    let endsAt = 0

    function paint(fractionLeft, mode) {
      const lit = Math.ceil(fractionLeft * TICKS)
      ticks.forEach((t, i) => {
        let c = color('--line-2') || '#3a352e'
        if (mode === 'idle') c = '#4a443b'
        else if (mode === 'done') c = color('--progress')
        else if (i < lit) c = color('--waiting')
        t.setAttribute('stroke', c)
      })
    }

    function setActions(list) {
      actions.innerHTML = ''
      list.forEach(([text, act, kind]) => {
        const b = document.createElement('button')
        b.className = `btn ${kind === 'primary' ? 'btn-primary' : 'btn-ghost'}`
        b.dataset.act = act
        b.textContent = text
        actions.appendChild(b)
      })
    }

    function say(text) {
      toast.textContent = text
    }

    function idle(message) {
      clearInterval(timer)
      panel.dataset.state = 'idle'
      label.textContent = 'Jar locked'
      time.textContent = `${WAIT_S} s wait`
      title.textContent = '"Rainy day" jar · 120 USDC'
      body.textContent = `This jar was made with a ${WAIT_S}-second demo wait. In the app, waits run from minutes on devnet up to days.`
      setActions([
        ['Request withdrawal', 'request', 'primary'],
        ['Withdraw right now', 'skip', 'ghost'],
      ])
      paint(1, 'idle')
      say(message || '')
    }

    function counting() {
      panel.dataset.state = 'counting'
      endsAt = Date.now() + WAIT_S * 1000
      label.textContent = 'Unlocks in'
      title.textContent = 'Withdrawal requested: 120 USDC'
      body.textContent = 'The countdown has started. You can cancel any time, but you cannot skip the wait.'
      setActions([
        ['Cancel and keep saving', 'cancel', 'primary'],
        ['Withdraw now', 'early', 'ghost'],
      ])
      say('')
      const tick = () => {
        const left = Math.max(0, endsAt - Date.now())
        time.textContent = `0m ${String(Math.ceil(left / 1000)).padStart(2, '0')}s`
        paint(left / (WAIT_S * 1000), 'counting')
        if (left <= 0) done()
      }
      tick()
      clearInterval(timer)
      timer = setInterval(tick, 200)
    }

    function done() {
      clearInterval(timer)
      panel.dataset.state = 'done'
      label.textContent = 'Wait is over'
      time.textContent = '✓'
      title.textContent = 'Still want it?'
      body.textContent = `Your ${WAIT_S}-second wait is up. 120 USDC can go back to your wallet now, or stay in Rainy day.`
      setActions([
        ['Keep saving', 'keep', 'primary'],
        ['Withdraw 120 USDC', 'withdraw', 'ghost'],
      ])
      paint(0, 'done')
      say('')
    }

    actions.addEventListener('click', (event) => {
      const act = event.target && event.target.dataset && event.target.dataset.act
      if (!act) return
      if (act === 'request') counting()
      else if (act === 'skip') say(`There is no skip button. Request a withdrawal and wait ${WAIT_S} seconds.`)
      else if (act === 'early') say("The wait can't be shortened, not even by you. That's the point.")
      else if (act === 'cancel') idle('Cancelled. A new request waits the full time again.')
      else if (act === 'keep') idle('Kept saving. Nice. A new request waits the full time again.')
      else if (act === 'withdraw') {
        panel.dataset.state = 'idle'
        title.textContent = 'Withdrawn (demo)'
        body.textContent =
          'In the app this is one transaction your wallet signs, and the program refuses it until the wait is over.'
        setActions([['Start over', 'reset', 'primary']])
        say('')
      } else if (act === 'reset') idle()
    })

    idle()
  }

  // ---- Screens used by the hero carousel ----
  const SHOTS = [
    [
      '01-home.png',
      'Home',
      'Every jar with its progress ring and value in lira, plus the total you have saved.',
      'Home: total saved in lira and a jar with its progress ring',
    ],
    [
      '02-create-review.png',
      'Create a jar',
      'Before you sign, the review spells it out: the wait can never be shortened, and only your wallet can withdraw.',
      'Review before creating a jar: the wait can never be shortened',
    ],
    [
      '03-jar-detail.png',
      'Jar detail',
      'Value in lira, a 7 or 30 day CoinGecko price chart, the steady vs panic card and every deposit and withdrawal.',
      'Jar detail: value in lira, CoinGecko price chart and the steady vs panic card',
    ],
    [
      '04-countdown.png',
      'Countdown',
      'The withdrawal waits behind a dial. Meanwhile, "what if you hadn\'t touched it?" shows the jar\'s value then and now.',
      'Countdown dial with the CoinGecko what-if comparison',
    ],
    [
      '05-still-want-it.png',
      'Still want it?',
      'When the wait ends a reminder brings you here: withdraw, or keep saving with one tap.',
      'Still want it? screen after the wait',
    ],
  ]

  // ---- Hero: three phones that slowly rotate through the screens ----
  const carousel = document.querySelector('[data-carousel]')
  const heroDots = document.querySelector('[data-hero-dots]')
  const heroCaption = document.querySelector('[data-hero-caption]')
  if (carousel && heroDots) {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const n = SHOTS.length
    let current = 0
    let paused = false

    const phones = SHOTS.map(([file, title, , alt], i) => {
      const fig = document.createElement('figure')
      fig.className = 'phone'
      const im = document.createElement('img')
      im.src = `assets/screens/${file}`
      im.alt = alt
      fig.appendChild(im)
      fig.addEventListener('click', () => heroShow(i))
      carousel.appendChild(fig)

      const dot = document.createElement('button')
      dot.setAttribute('role', 'tab')
      dot.setAttribute('aria-label', title)
      dot.addEventListener('click', () => heroShow(i))
      heroDots.appendChild(dot)
      return fig
    })

    function heroShow(i) {
      current = (i + n) % n
      phones.forEach((fig, j) => {
        const offset = (j - current + n) % n
        fig.className =
          'phone ' +
          (offset === 0 ? 'is-center' : offset === 1 ? 'is-next' : offset === n - 1 ? 'is-prev' : 'is-hidden')
        fig.setAttribute('aria-hidden', String(offset !== 0))
      })
      heroCaption.textContent = SHOTS[current][1]
      heroDots.querySelectorAll('button').forEach((d, j) => d.setAttribute('aria-selected', String(current === j)))
    }

    const hero = carousel.closest('.hero-visual')
    hero.addEventListener('mouseenter', () => (paused = true))
    hero.addEventListener('mouseleave', () => (paused = false))
    heroShow(0)
    if (!reduceMotion) {
      setInterval(() => {
        if (!paused && !document.hidden) heroShow(current + 1)
      }, 5000)
    }
  }
})()
