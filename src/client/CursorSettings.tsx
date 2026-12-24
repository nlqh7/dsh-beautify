/** Cursor artwork, sizing and state controls for the appearance section. */
import { useState, type ChangeEvent } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { DreamSkinInjected, DreamSkinSettingsProps } from './DreamSkinSettings.tsx'
import { CURSOR_CLASSIC_HIDPI_IMAGES, CURSOR_HIDPI_IMAGES } from './cursor-hidpi-images.ts'
import { CURSOR_UPLOAD_STATES, cursorSkinFor, readCursorUploads, type CursorSkinId } from './cursor-images.ts'
import type { CursorRenderer } from './cursor-native.ts'
import { Knob, Segmented } from './ui/index.ts'
import { CURSOR_STATE_KEYS } from './locales.ts'
import css from './DreamSkinSettings.module.css'


type CursorSettingsProps = Pick<DreamSkinInjected,
  'setCursorEnabled' | 'setCursorSkin' | 'setCursorSize' | 'setCursorRenderer'
  | 'saveCursorUpload' | 'setCursorStateOverride'
> & {
  enabled: boolean
  skin: CursorSkinId
  size: number
  renderer: CursorRenderer
  stateOverrides: Record<string, boolean>
  t: DreamSkinSettingsProps['t']
}

/**
 * Render the cursor controls and preview.
 * @param props Current cursor settings and their update actions.
 * @returns Cursor settings card.
 */
export function CursorSettings({
  enabled, skin, size, renderer, stateOverrides, t,
  setCursorEnabled, setCursorSkin, setCursorSize, setCursorRenderer, saveCursorUpload, setCursorStateOverride,
}: CursorSettingsProps) {
  const [uploads, setUploads] = useState(readCursorUploads)
  const [uploadError, setUploadError] = useState<string>()
  const label = t(
    skin === 'minimal' ? 'cursorMinimal'
      : skin === 'whale-classic' ? 'cursorWhaleClassic'
        : skin === 'whale' ? 'whale' : 'custom',
  )
  const stockArt = skin === 'minimal'
    ? cursorSkinFor('minimal').default?.image
    : skin === 'whale-classic'
      ? CURSOR_CLASSIC_HIDPI_IMAGES.default ?? cursorSkinFor('whale-classic').default?.image
      : CURSOR_HIDPI_IMAGES.default ?? cursorSkinFor('whale').default?.image
  const art = skin === 'custom' ? uploads.default ?? stockArt : stockArt

  const writeUpload = (state: string, value: string | null): void => {
    setUploadError(undefined)
    saveCursorUpload(state, value)
    setUploads(readCursorUploads())
  }
  const pickImage = (state: string, event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file === undefined) return
    setUploadError(undefined)
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') writeUpload(state, reader.result)
    }
    reader.onerror = () => { setUploadError(state) }
    reader.readAsDataURL(file)
  }

  return (
    <section className={`${css.section} ${css.cursorCard}`} aria-label={t('cursor')}>
      <div className={css.cursorHeader}>
        <h4 className={css.sectionTitle}>{t('cursor')}</h4>
        <Switch label={t('cursorEffect')} checked={enabled} onChange={setCursorEnabled} />
      </div>
      <div className={css.cursorLayout}>
        <div className={css.cursorPreview} role="group" aria-label={t('cursorPreview')}>
          <div className={css.cursorSample} aria-hidden="true">
            {enabled && art !== undefined
              ? <img src={art} alt="" width={size} height={size} draggable={false} />
              : <span>↖</span>}
          </div>
          <span className={css.cursorPreviewLabel}>{enabled ? label : t('cursorSystem')}</span>
          <input aria-label={t('cursorText')} className={css.cursorPreviewInput} value={t('cursorSampleText')} readOnly />
        </div>
        <div className={css.cursorControls}>
          {enabled ? (
            <>
              <Segmented<CursorSkinId>
                label={t('cursorSkin')}
                value={skin}
                options={[
                  { id: 'whale', label: t('whale') },
                  { id: 'whale-classic', label: t('cursorWhaleClassic') },
                  { id: 'minimal', label: t('cursorMinimalShort') },
                  { id: 'custom', label: t('custom') },
                ]}
                onSelect={setCursorSkin}
              />
              <Knob label={t('cursorSize')} value={size} min={24} max={64} step={4} unit="px" onChange={setCursorSize} />
            </>
          ) : <p className={css.hint}>{t('nativeCursorHint')}</p>}
        </div>
      </div>
      {enabled && (
        <details className={css.cursorDetails}>
          <summary>{t('cursorAdvanced')}</summary>
          <div className={css.cursorDetailBody}>
            <Segmented<CursorRenderer>
              label={t('cursorRenderer')}
              value={renderer}
              options={[
                { id: 'native', label: t('cursorRendererNative') },
                { id: 'follower', label: t('cursorRendererFollower') },
              ]}
              onSelect={setCursorRenderer}
            />
            <div className={css.cursorStates}>
              {CURSOR_UPLOAD_STATES.map(({ id }) => {
                const stateLabel = t(CURSOR_STATE_KEYS[id as keyof typeof CURSOR_STATE_KEYS])
                const checked = id === 'drag' ? stateOverrides[id] === true : stateOverrides[id] !== false
                return (
                  <div key={id} className={css.cursorStateRow}>
                    <span>{stateLabel}</span>
                    <Switch label={stateLabel} checked={checked} onChange={(value) => { setCursorStateOverride(id, value) }} />
                  </div>
                )
              })}
            </div>
            {skin === 'custom' && (
              <div className={css.paramGroup}>
                <div className={css.paramGroupTitle}>{t('customCursorImages')}</div>
                {CURSOR_UPLOAD_STATES.map(({ id }) => {
                  const stateLabel = t(CURSOR_STATE_KEYS[id as keyof typeof CURSOR_STATE_KEYS])
                  const image = uploads[id]
                  return (
                    <div key={id} className={css.uploadRow}>
                      <span className={css.uploadLabel}>{stateLabel}</span>
                      {image !== undefined && <img className={css.uploadThumb} src={image} alt="" />}
                      <label className={css.uploadBtn}>
                        {t('chooseImage')}
                        <input type="file" aria-label={stateLabel} accept="image/png,image/webp,image/jpeg" onChange={(event) => { pickImage(id, event) }} />
                      </label>
                      {image !== undefined && <Button variant="outline" size="sm" onClick={() => { writeUpload(id, null) }}>{t('remove')}</Button>}
                      {uploadError === id && <span role="alert">{t('cursorUploadFailed')}</span>}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  )
}
