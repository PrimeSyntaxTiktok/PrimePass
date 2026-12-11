<p align="center"><img src="brand/icon.svg" width="120" alt="Veyl"></p>

<h1 align="center">Veyl</h1>
<p align="center"><b>Vos secrets, sous voile.</b><br>Coffre-fort chiffré pour mots de passe, cartes, notes et codes 2FA — sur PC, Android et le web.<br><sub>Anciennement PrimePass.</sub></p>

<p align="center">
  <a href="https://primesyntaxtiktok.github.io/PrimePass/">Version web</a> ·
  <a href="https://github.com/PrimeSyntaxTiktok/PrimePass/releases/latest">Télécharger pour Windows et Android</a>
</p>

## Sécurité
- Chiffrement de bout en bout : AES-GCM 256 bits, clé dérivée du mot de passe maître (PBKDF2-SHA256, 600 000 itérations). Le serveur ne reçoit que des données chiffrées.
- Déverrouillage rapide propre à chaque appareil : code PIN, Windows Hello, empreinte/visage Android (Keystore), clé d’accès WebAuthn sur le web.
- Verrouillage automatique, presse-papiers vidé après 30 s, captures d’écran bloquées sur Android (réglable).

## Structure
| Dossier | Contenu |
|---|---|
| `app/` | Application web (partagée par toutes les plateformes) |
| `electron/` | Application Windows (Electron) |
| `installer/` | Installateur Windows personnalisé (WPF) |
| `android/` | Application Android (Capacitor) |
| `brand/` | Logo et icônes |

## Publier une version
1. Écrire `release-notes/vX.Y.Z.md`.
2. `python scripts/release.py X.Y.Z` — GitHub Actions compile l’installateur Windows et l’APK puis publie la release. Les applications installées proposent ensuite la mise à jour.

## Développement
```
npm install
npm start            # application Windows
npm run serve        # version web sur http://localhost:5180
npm run dist:win     # installateur dist/Veyl-Setup-X.Y.Z.exe
```
