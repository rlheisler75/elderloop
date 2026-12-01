// PointClickCare's official "Sign in with PointClickCare" button (Developer Portal → Sign In With
// PointClickCare → Download Sign in buttons, Wide set, saved in public/brand/pointclickcare/).
// PointClickCare requires this artwork for the sign-in step: don't change its colour or aspect ratio.
// Light set normally, Dark set in dark mode; hover and disabled states are their own images.
const IMG = (set, state) => `/brand/pointclickcare/sign-in-${set}-${state}.svg`

export default function PccSignInButton({ onClick, disabled = false, busy = false }) {
  const off = disabled || busy
  return (
    <button type="button" onClick={onClick} disabled={off} aria-label="Sign in with PointClickCare"
      className={`group relative inline-block w-[229px] h-[46px] ${off ? 'cursor-default' : 'cursor-pointer'}`}>
      {off ? (
        <>
          <img src={IMG('default', 'disabled')} alt="" width={229} height={46} className="dark:hidden" />
          <img src={IMG('dark', 'disabled')} alt="" width={229} height={46} className="hidden dark:block" />
        </>
      ) : (
        <>
          <img src={IMG('default', 'base')} alt="" width={229} height={46} className="dark:hidden group-hover:hidden" />
          <img src={IMG('default', 'hover')} alt="" width={229} height={46} className="hidden group-hover:block dark:!hidden" />
          <img src={IMG('dark', 'base')} alt="" width={229} height={46} className="hidden dark:block dark:group-hover:hidden" />
          <img src={IMG('dark', 'hover')} alt="" width={229} height={46} className="hidden dark:group-hover:block" />
        </>
      )}
    </button>
  )
}
