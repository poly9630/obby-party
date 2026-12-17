import './style.css'
import { Game } from './game/game'
import { connect } from './game/net'
import { Sfx } from './game/sfx'
import { Lobby } from './lobby'

if (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) {
  document.documentElement.classList.add('touch')
}

const view = document.querySelector('#view')
const lobbyRoot = document.querySelector('#lobby')
if (!(view instanceof HTMLElement) || !(lobbyRoot instanceof HTMLElement)) {
  throw new Error('Missing game roots')
}

const sfx = new Sfx()
const game = new Game(view, sfx)

const lobby = new Lobby(lobbyRoot, {
  onChange: (name, colors) => game.setPreview(name, colors),
  onSubmit: (choice) => {
    sfx.unlock()
    lobby.setBusy(true)
    void connect(choice).then((result) => {
      if (result.kind === 'denied') {
        lobby.setBusy(false)
        lobby.setError(result.message)
        return
      }
      lobby.hide()
      game.start(result)
    })
  },
})
