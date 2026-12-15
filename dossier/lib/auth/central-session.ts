// Repris du dossier patient du Bloc (Anesthesie-Reanimation_frontend) — lecture seule
// dans le laboratoire : appels directs à la passerelle avec le jeton de session du labo.
// Session SSO centrale : le token est émis par le service d'authentification central
// (auth-service) au login sur https://auth-client-dun.vercel.app/login, qui redirige
// ensuite vers notre baseUrl avec ?accessToken=... . On ne fait ici que décoder/stocker ce
// token — la vérification de signature a lieu côté backend (CentralAuthGuard).

// L'Endoscopie garde sa session dans localStorage (clé current_auth_context,
// champ accessToken) : le dossier commun ne fait que la lire.
const STORAGE_KEY = 'current_auth_context'
// Nom STABLE du service, pas son id : un id peut changer côté registre central (déjà arrivé
// silencieusement pour Endoscopie, voir Anesthesie-Reanimation_backend) — un nom reste stable
// sans redéploiement. Cette valeur est CRITIQUE : trouverAccesService() en dépend pour trouver
// notre entrée dans le token de CHAQUE utilisateur — une valeur périmée déconnecterait tout le
// monde silencieusement.
const SERVICE_NAME = process.env.NEXT_PUBLIC_SERVICE_NAME || ''

export interface ServiceAcces {
  serviceId: string
  serviceName: string
  baseUrl: string
  roleId: string
  roleName: string
  permissions: string[]
  chu: {
    id: string
    name: string
    address?: string
    phone?: string
    email?: string
    responsable?: string
    logoUrl?: string
  }
}

export interface CentralTokenPayload {
  userId: string
  name: string
  firstname: string
  email: string
  services: ServiceAcces[]
  iat: number
  exp: number
}

export function decoderToken(token: string): CentralTokenPayload | null {
  try {
    const [, payloadB64] = token.split('.')
    const json = atob(payloadB64.replace(/-/g, '+').replace(/_/g, '/'))
    return JSON.parse(decodeURIComponent(escape(json)))
  } catch {
    return null
  }
}

export function estExpire(payload: CentralTokenPayload): boolean {
  return !payload.exp || Date.now() >= payload.exp * 1000
}

export function trouverAccesService(payload: CentralTokenPayload): ServiceAcces | null {
  // Lecture seule : sans nom configuré, le premier service du jeton suffit.
  return payload.services?.find(s => s.serviceName === SERVICE_NAME) || payload.services?.[0] || null
}

export function lireTokenStocke(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const brut = localStorage.getItem(STORAGE_KEY)
    const jeton = brut ? (JSON.parse(brut) as { accessToken?: string }).accessToken : null
    return jeton || null
  } catch {
    return null
  }
}

// La session appartient à l'Endoscopie (contexts/AuthContext) : rien à écrire ici.
export function stockerToken(_token: string) {}

export function effacerSession() {}

// Renvoie la session valide (token + payload + accès à notre service) si elle existe,
// null sinon — sans effet de bord (ne redirige pas, ne modifie pas le storage).
export function obtenirSessionValide(): { token: string; payload: CentralTokenPayload; acces: ServiceAcces } | null {
  const token = lireTokenStocke()
  if (!token) return null
  const payload = decoderToken(token)
  if (!payload || estExpire(payload)) return null
  const acces = trouverAccesService(payload)
  if (!acces) return null
  return { token, payload, acces }
}

export function redirigerVersLogin() {
  if (typeof window === 'undefined') return
  const loginUrl = process.env.NEXT_PUBLIC_LOGIN_URL
  if (!loginUrl) {
    console.error('NEXT_PUBLIC_LOGIN_URL non configuré — impossible de rediriger vers la connexion')
    return
  }
  window.location.href = loginUrl
}
