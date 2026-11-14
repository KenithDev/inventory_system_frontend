/** Lectura de códigos de barras con la cámara (RF06). */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Html5Qrcode, Html5QrcodeSupportedFormats, type CameraDevice } from 'html5-qrcode'

export const CONFIGURACION_CAMARA = { fps: 10, qrbox: { width: 260, height: 160 } }

const PATRON_CAMARA_TRASERA = /back|trasera|rear|environment|posterior/i

function elegirCamaraPorDefecto(camaras: CameraDevice[]): number {
  const indice = camaras.findIndex((c) => PATRON_CAMARA_TRASERA.test(c.label))
  return indice >= 0 ? indice : 0
}

const PAUSA_TRAS_LECTURA_MS = 1800

const DESTELLO_MS = 500

const MENSAJE_SIN_CAMARA =
  'No se pudo acceder a la cámara. Usa el lector USB o escribe el código manualmente.'

// Cola global de encendido/apagado de la cámara. Es global y no un ref porque
// el dispositivo es uno solo: dos componentes que monten el escáner a la vez
// deben turnarse, no pelearse por él.
let cadenaCamara: Promise<void> = Promise.resolve()

interface Opciones {
  /** Enciende o apaga la cámara. Cambiarlo a `false` libera el dispositivo. */
  activo: boolean
  onDetectado: (codigo: string) => void
  formatos?: Html5QrcodeSupportedFormats[]
}

export function useEscanerCamara(elementId: string, opciones: Opciones) {
  const { activo, formatos } = opciones

  const scannerRef = useRef<Html5Qrcode | null>(null)
  const bloqueadoHasta = useRef(0)
  const onDetectadoRef = useRef(opciones.onDetectado)
  onDetectadoRef.current = opciones.onDetectado

  const [errorCamara, setErrorCamara] = useState<string | null>(null)
  const [camaras, setCamaras] = useState<CameraDevice[]>([])
  const [indiceCamara, setIndiceCamara] = useState(0)
  const [cambiandoCamara, setCambiandoCamara] = useState(false)
  const [destello, setDestello] = useState(false)

  const alDetectar = useCallback((codigo: string) => {
    const ahora = Date.now()
    if (ahora < bloqueadoHasta.current) return
    bloqueadoHasta.current = ahora + PAUSA_TRAS_LECTURA_MS

    setDestello(true)
    window.setTimeout(() => setDestello(false), DESTELLO_MS)
    onDetectadoRef.current(codigo)
  }, [])

  useEffect(() => {
    if (!activo) return

    let detenido = false

    // El arranque espera al apagado anterior. Con StrictMode el efecto se monta,
    // se desmonta y se vuelve a montar: sin esta cola, la segunda instancia de
    // Html5Qrcode toma el mismo elemento mientras la primera aún se está
    // deteniendo, y la librería deja el DOM a medias (pantalla en blanco).
    const arranque = cadenaCamara.then(async () => {
      if (detenido) return null

      const scanner = new Html5Qrcode(elementId, {
        formatsToSupport: formatos ?? [
          Html5QrcodeSupportedFormats.EAN_13,
          Html5QrcodeSupportedFormats.QR_CODE,
        ],
        verbose: false,
      })
      scannerRef.current = scanner

      let lista: CameraDevice[]
      try {
        lista = await Html5Qrcode.getCameras()
      } catch {
        if (!detenido) setErrorCamara(MENSAJE_SIN_CAMARA)
        return scanner
      }

      if (detenido) return scanner
      if (lista.length === 0) {
        setErrorCamara(
          'Este dispositivo no reporta ninguna cámara. Usa el lector USB o escribe el código manualmente.',
        )
        return scanner
      }

      const indiceInicial = elegirCamaraPorDefecto(lista)
      try {
        await scanner.start(lista[indiceInicial].id, CONFIGURACION_CAMARA, alDetectar, undefined)
      } catch {
        if (!detenido) setErrorCamara(MENSAJE_SIN_CAMARA)
        return scanner
      }

      if (!detenido) {
        setCamaras(lista)
        setIndiceCamara(indiceInicial)
      }
      return scanner
    })

    cadenaCamara = arranque.catch(() => null).then(() => undefined)

    return () => {
      detenido = true
      scannerRef.current = null
      // El apagado se encola detrás del arranque: detener algo que todavía no
      // terminó de encenderse es justo lo que dejaba la cámara colgada.
      cadenaCamara = arranque
        .then(async (scanner) => {
          if (!scanner) return
          if (scanner.isScanning) await scanner.stop()
          scanner.clear()
        })
        .catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, elementId])

  const cambiarCamara = useCallback(async () => {
    const scanner = scannerRef.current
    if (!scanner || camaras.length < 2 || cambiandoCamara) return

    const siguiente = (indiceCamara + 1) % camaras.length
    setCambiandoCamara(true)
    try {
      if (scanner.isScanning) await scanner.stop()
      await scanner.start(camaras[siguiente].id, CONFIGURACION_CAMARA, alDetectar, undefined)
      setIndiceCamara(siguiente)
      setErrorCamara(null)
    } catch {
      setErrorCamara('No se pudo cambiar de cámara.')
    } finally {
      setCambiandoCamara(false)
    }
  }, [camaras, cambiandoCamara, indiceCamara, alDetectar])

  return {
    errorCamara,
    camaras,
    indiceCamara,
    cambiandoCamara,
    cambiarCamara,
    destello,
    dimensionesCaja: CONFIGURACION_CAMARA.qrbox,
  }
}
