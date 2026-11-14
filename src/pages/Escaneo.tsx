/** Escanear — RF06 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { listarProductosApi, type Producto } from '../api/client'
import { useEscanerCamara } from '../hooks/useEscanerCamara'
import MarcoEscaner from '../components/MarcoEscaner'
import { Barcode, Camera, PackageSearch, Search, SwitchCamera } from 'lucide-react'

const LECTOR_ID = 'lector-camara'

const INTERVALO_MAX_ENTRE_TECLAS_MS = 150

function mensajeDeError(error: unknown): string {
  if (isAxiosError(error)) {
    const detalle = error.response?.data?.detail
    if (typeof detalle === 'string') return detalle
    if (!error.response) return 'Sin conexión con el servidor.'
  }
  return 'No se pudo buscar el producto.'
}

export default function Escaneo() {
  const navigate = useNavigate()
  const bufferTeclado = useRef('')
  const ultimaTecla = useRef(0)

  const [codigoManual, setCodigoManual] = useState('')
  const [producto, setProducto] = useState<Producto | null>(null)
  const [noEncontrado, setNoEncontrado] = useState<string | null>(null)

  const busqueda = useMutation({
    mutationFn: (codigo: string) => listarProductosApi({ codigo_barras: codigo }),
    onSuccess: (pagina, codigo) => {
      if (pagina.items.length > 0) {
        setProducto(pagina.items[0])
        setNoEncontrado(null)
      } else {
        setProducto(null)
        setNoEncontrado(`Ningún producto tiene el código "${codigo}".`)
      }
    },
  })

  const buscarCodigo = useCallback(
    (codigoCrudo: string) => {
      const codigo = codigoCrudo.trim()
      if (!codigo) return
      busqueda.mutate(codigo)
    },
    [busqueda],
  )

  const {
    errorCamara,
    camaras,
    indiceCamara,
    cambiandoCamara,
    cambiarCamara,
    destello,
    dimensionesCaja,
  } = useEscanerCamara(LECTOR_ID, { activo: true, onDetectado: buscarCodigo })

  useEffect(() => {
    function alTeclado(evento: KeyboardEvent) {
      const activo = document.activeElement
      if (activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement) {
        return
      }

      const ahora = Date.now()
      if (ahora - ultimaTecla.current > INTERVALO_MAX_ENTRE_TECLAS_MS) {
        bufferTeclado.current = ''
      }
      ultimaTecla.current = ahora

      if (evento.key === 'Enter') {
        const codigo = bufferTeclado.current
        bufferTeclado.current = ''
        if (codigo.length >= 4) buscarCodigo(codigo)
        return
      }
      if (evento.key.length === 1) {
        bufferTeclado.current += evento.key
      }
    }

    window.addEventListener('keydown', alTeclado)
    return () => window.removeEventListener('keydown', alTeclado)
  }, [buscarCodigo])

  function alEnviarCodigoManual(evento: React.FormEvent) {
    evento.preventDefault()
    buscarCodigo(codigoManual)
    setCodigoManual('')
  }

  return (
    <section className="pantalla">
      <header className="pantalla-cabecera">
        <h1>
          <Barcode size={24} aria-hidden="true" /> Escanear código de barras
        </h1>
        <p>
          Apunta la cámara al código de barras del producto, usa el lector láser USB, o
          escríbelo manualmente.
        </p>
      </header>

      {errorCamara && (
        <p className="aviso-info" role="status">
          {errorCamara}
        </p>
      )}

      {/* El div del lector queda vacío para React: html5-qrcode reescribe su
          contenido, y si React también renderiza ahí dentro pierde sus nodos y
          la pantalla se queda en blanco. El marco va como hermano superpuesto. */}
      <div className="lector-envoltorio">
        <div id={LECTOR_ID} className="lector-camara" />
        {!errorCamara && (
          <MarcoEscaner
            activo={!busqueda.isPending}
            destello={destello}
            ancho={dimensionesCaja.width}
            alto={dimensionesCaja.height}
          />
        )}
      </div>

      {camaras.length > 1 && (
        <button
          type="button"
          className="boton-plano"
          onClick={cambiarCamara}
          disabled={cambiandoCamara}
        >
          <SwitchCamera size={16} aria-hidden="true" />
          {cambiandoCamara
            ? 'Cambiando…'
            : `Cambiar cámara (${camaras[indiceCamara]?.label || `#${indiceCamara + 1}`})`}
        </button>
      )}

      <form className="filtros" onSubmit={alEnviarCodigoManual}>
        <input
          type="text"
          autoComplete="off"
          value={codigoManual}
          onChange={(e) => setCodigoManual(e.target.value)}
          placeholder="Código de barras"
          aria-label="Código de barras"
        />
        <button type="submit" disabled={!codigoManual.trim()}>
          <Search size={16} aria-hidden="true" />
          Buscar
        </button>
      </form>

      {busqueda.isPending && (
        <p className="cargando">
          <Camera size={15} aria-hidden="true" /> Buscando…
        </p>
      )}

      {busqueda.isError && (
        <p className="aviso-error" role="alert">
          {mensajeDeError(busqueda.error)}
        </p>
      )}

      {noEncontrado && !busqueda.isPending && (
        <p className="aviso-error" role="alert">
          {noEncontrado}
        </p>
      )}

      {producto && !busqueda.isPending && (
        <div className="confirmacion" role="status">
          <div>
            <strong>{producto.nombre}</strong>
            <div className="mono">
              {producto.codigo_sku} · {producto.codigo_barras}
            </div>
            <div>
              {producto.familia} · {producto.especie}
            </div>
          </div>
          <button
            type="button"
            className="boton-plano"
            onClick={() => navigate('/movimientos', { state: { producto_id: producto.id } })}
          >
            <PackageSearch size={15} aria-hidden="true" />
            Registrar movimiento
          </button>
        </div>
      )}
    </section>
  )
}
