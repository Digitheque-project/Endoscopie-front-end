import type { CSSProperties } from 'react'

/**
 * Icône du module de prescription (repris du Bloc) : les noms sont ceux des icônes
 * Material, déjà chargées par l'Endoscopie — affichées telles quelles.
 */
export function Icone({ nom, className, style, title }: {
  nom: string | null | undefined
  className?: string
  style?: CSSProperties
  title?: string
}) {
  return (
    <span aria-hidden={title ? undefined : true} title={title} style={style} className={`material-symbols-outlined leading-none ${className ?? ''}`}>
      {nom || 'circle'}
    </span>
  )
}
