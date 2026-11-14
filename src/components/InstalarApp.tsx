/** Invitación a instalar la aplicación en el dispositivo. */
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Download, Share, SquarePlus, X } from 'lucide-react'

const CLAVE_DESCARTADO = 'inventario-instalacion-descartada'

/** El aviso espera a que la app cargue: si aparece de golpe al abrir, se
 *  descarta por reflejo antes de leerlo. */
const RETRASO_IOS_MS = 2500

/** No forma parte de la librería estándar de TypeScript: solo Chromium. */
interface EventoInstalacion extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function yaInstalada(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  )
}

function esIOS(): boolean {
  const ua = navigator.userAgent
  const iPadModerno = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
  return /iPad|iPhone|iPod/.test(ua) || iPadModerno
}

/** En iOS solo Safari puede añadir a la pantalla de inicio: Chrome, Firefox
 *  y Edge usan el mismo motor pero no exponen esa opción. Mostrarles los
 *  pasos sería mandarlos a buscar un botón que no existe. */
function esSafariIOS(): boolean {
  const ua = navigator.userAgent
  return esIOS() && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome/.test(ua)
}

export default function InstalarApp() {
  const [evento, setEvento] = useState<EventoInstalacion | null>(null)
  const [visible, setVisible] = useState(false)
  const [mostrarPasosIOS, setMostrarPasosIOS] = useState(false)

  const enLogin = useLocation().pathname === '/login'

  useEffect(() => {
    if (yaInstalada() || localStorage.getItem(CLAVE_DESCARTADO) === '1') return

    // iOS no dispara `beforeinstallprompt`: no hay forma de instalar por
    // código, solo explicar el gesto. Por eso este caso va aparte.
    if (esIOS()) {
      if (!esSafariIOS()) return
      const t = setTimeout(() => {
        setMostrarPasosIOS(true)
        setVisible(true)
      }, RETRASO_IOS_MS)
      return () => clearTimeout(t)
    }

    const alPoderInstalar = (e: Event) => {
      e.preventDefault()
      setEvento(e as EventoInstalacion)
      setVisible(true)
    }

    const alInstalar = () => setVisible(false)

    window.addEventListener('beforeinstallprompt', alPoderInstalar)
    window.addEventListener('appinstalled', alInstalar)
    return () => {
      window.removeEventListener('beforeinstallprompt', alPoderInstalar)
      window.removeEventListener('appinstalled', alInstalar)
    }
  }, [])

  async function instalar() {
    if (!evento) return
    await evento.prompt()
    const { outcome } = await evento.userChoice
    setEvento(null)
    if (outcome === 'accepted') setVisible(false)
  }

  function descartar() {
    localStorage.setItem(CLAVE_DESCARTADO, '1')
    setVisible(false)
  }

  if (!visible) return null

  return (
    <div
      className={enLogin ? 'instalar instalar-arriba' : 'instalar'}
      role="dialog"
      aria-label="Instalar la aplicación"
    >
      <div className="instalar-texto">
        <strong>Instala la aplicación</strong>
        {mostrarPasosIOS ? (
          <>
            <span>Para usarla a pantalla completa y sin conexión:</span>
            {/* Los iconos reproducen los del propio iOS: el usuario los busca
                en la barra, no lee el nombre del botón. */}
            <ol className="instalar-pasos">
              <li>
                <Share size={16} aria-hidden="true" />
                Toca <b>Compartir</b> en la barra de Safari
              </li>
              <li>
                <SquarePlus size={16} aria-hidden="true" />
                Elige <b>Añadir a pantalla de inicio</b>
              </li>
            </ol>
          </>
        ) : (
          <span>Ábrela a pantalla completa y registra movimientos aunque no haya señal.</span>
        )}
      </div>

      <div className="instalar-acciones">
        {!mostrarPasosIOS && (
          <button type="button" onClick={instalar}>
            <Download size={16} aria-hidden="true" />
            Instalar
          </button>
        )}
        <button type="button" className="instalar-cerrar" onClick={descartar} aria-label="Ahora no">
          <X size={15} aria-hidden="true" />
          Ahora no
        </button>
      </div>
    </div>
  )
}
