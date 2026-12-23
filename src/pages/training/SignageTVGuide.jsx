import { Steps, Tip, SectionBlock, GuideHeader, GuideMasthead, GuideTOC, QuickRefTable, GuideFooter } from './TrainingComponents'

const B = ({ children }) => <b className="text-slate-900">{children}</b>
const Code = ({ children }) => <pre className="text-[13px] bg-slate-900 text-slate-100 rounded-xl p-4 overflow-x-auto whitespace-pre-wrap break-all mb-6">{children}</pre>
const C = ({ children }) => <code className="text-[13px] bg-slate-100 text-slate-800 rounded px-1.5 py-0.5">{children}</code>

const NAV = [
  { id: 'need',    num: '01', label: 'What you need' },
  { id: 'address', num: '02', label: "The screen's address" },
  { id: 'windows', num: '03', label: 'Windows PC (sound on)' },
  { id: 'click',   num: '04', label: 'Any TV: click once' },
  { id: 'videos',  num: '05', label: 'Posting a video' },
  { id: 'test',    num: '06', label: 'Testing and fixes' },
]

const SHORTCUT = `"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --kiosk --autoplay-policy=no-user-gesture-required --noerrdialogs --disable-session-crashed-bubble --disable-infobars https://elderloop.xyz/1001-lobby`

export default function SignageTVGuide() {
  return (
    <div className="min-h-screen bg-slate-50">
      <GuideHeader backTo="/training" backLabel="← All training guides" />
      <GuideMasthead
        eyebrow="ElderLoop Setup Guide"
        title="Digital Signage TVs"
        dek="Setting up a lobby or hallway TV to show ElderLoop's signage full screen, start by itself when the computer turns on, and play announcement videos with sound."
        chips={['For: IT, Maintenance, Activities, Communication', 'Where: Communication → Digital Signage', 'One-time setup per TV']}
      />

      <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-[200px_minmax(0,1fr)] gap-10 py-4">
        <GuideTOC nav={NAV} />

        <main className="min-w-0">

          <SectionBlock id="need" num="01" title="What you need"
            dek="Any TV with an HDMI input, and a small computer that runs Google Chrome plugged into it.">
            <Steps items={[
              { k: '•', text: <><B>Best:</B> a small Windows PC (a mini PC or a stick PC) running Google Chrome. It can start the signage by itself and play video sound with no one touching it (section 03).</> },
              { k: '•', text: <><B>Also works:</B> a smart TV's own web browser, a Fire TV Stick with the Silk browser, or a Chromebook. These show everything, but videos play with the sound off unless someone clicks the screen once after it loads (section 04).</> },
              { k: '•', text: <>A wired network cable or steady Wi-Fi. The screen updates itself when staff change announcements, menus or events, and it keeps the last thing it showed if the internet drops.</> },
              { k: '•', text: <>Speakers: the TV's own speakers are fine. Turn the TV's volume to a comfortable level once; ElderLoop plays videos at full volume and the TV sets how loud that is.</> },
            ]} />
            <Tip>Browsers never let a web page start a video with sound on its own. That's why sound needs one of the two setups below. Without either one, videos still play, just silently.</Tip>
          </SectionBlock>

          <SectionBlock id="address" num="02" title="The screen's address"
            dek="Each TV has its own web address, made in ElderLoop.">
            <Steps items={[
              { k: 1, text: <>Open <B>Communication → Digital Signage</B> and add a screen (for example <B>Lobby</B>), or use one already there.</> },
              { k: 2, text: <>Pick the layout <B>TV slideshow</B> for videos: one full-screen slide at a time. The <B>Signage</B> board layout shows announcements without their videos.</> },
              { k: 3, text: <>Copy the screen's address. It looks like <C>https://elderloop.xyz/1001-lobby</C>: your community number, then the screen name. You'll use it below.</> },
            ]} />
          </SectionBlock>

          <SectionBlock id="windows" num="03" title="Windows PC: starts by itself, sound on" roleNote="IT or Maintenance"
            dek="A desktop shortcut that opens Chrome full screen on the signage with sound allowed, placed in the Startup folder so it runs every time the PC turns on.">
            <Steps items={[
              { k: 1, text: <>Install <B>Google Chrome</B> on the PC if it isn't there.</> },
              { k: 2, text: <>Right-click the desktop → <B>New → Shortcut</B>. In the location box, paste the line below, with your screen's address at the end in place of <C>https://elderloop.xyz/1001-lobby</C>:</> },
            ]} />
            <Code>{SHORTCUT}</Code>
            <Steps items={[
              { k: 3, text: <>Click <B>Next</B>, name it <B>ElderLoop Signage</B>, and click <B>Finish</B>. Double-click it to check: Chrome opens full screen on the signage.</> },
              { k: 4, text: <>To make it start by itself: press <B>Windows key + R</B>, type <C>shell:startup</C>, press Enter, and copy the shortcut into the folder that opens.</> },
              { k: 5, text: <>Keep the PC awake: <B>Settings → System → Power</B> → set Screen and Sleep to <B>Never</B>. Turn off Windows updates restarting during the day (<B>Windows Update → Advanced options → Active hours</B>).</> },
              { k: 6, text: <>So it comes back after a power cut: have Windows sign in by itself (your IT person can set automatic sign-in for a signage-only account), and if the PC's setup screen (BIOS) has <B>Restore on AC power loss</B>, set it to <B>Power On</B>.</> },
            ]} />
            <Tip>To leave kiosk mode on the TV, press <B>Alt + F4</B> with a keyboard plugged in. Make sure every Chrome window is closed before testing the shortcut, or Chrome ignores the sound setting. The setting only applies to this shortcut, not to anyone's everyday browsing.</Tip>
          </SectionBlock>

          <SectionBlock id="click" num="04" title="Any TV: click the screen once"
            dek="For smart TVs, Fire TV and Chromebooks, where you can't add the setting above.">
            <Steps items={[
              { k: 1, text: <>Open the screen's address in the TV's browser and make it full screen.</> },
              { k: 2, text: <>Click anywhere on the screen once (with the TV remote's select button, a mouse, or a tap). That tells the browser a person is there, and videos play with sound from then on.</> },
            ]} />
            <Tip warn>The click lasts until the page reloads. ElderLoop reloads screens by itself when it's updated, and a TV that's turned off and on starts fresh, so the sound stops until someone clicks again. Use the Windows setup (section 03) for screens that should always have sound.</Tip>
          </SectionBlock>

          <SectionBlock id="videos" num="05" title="Posting a video" roleNote="Communication staff"
            dek="Videos go on announcements.">
            <Steps items={[
              { k: 1, text: <><B>Communication → New Announcement</B> (or edit one). Under <B>Video</B>, upload a short clip (MP4, WebM or MOV, up to 50 MB) or paste a YouTube link.</> },
              { k: 2, text: <>Choose <B>Where it plays</B> (full screen, or left or right of the text) and <B>How often</B> (every time through the slideshow, every other time, or every third time).</> },
              { k: 3, text: <>Tick <B>Play with sound</B> if it should be heard. Screens set up for sound play it out loud; the rest play it silently.</> },
              { k: 4, text: <>The slide stays up until the clip ends (5 minutes at most), then the slideshow moves on.</> },
            ]} />
            <Tip>Keep clips short (under a minute is best) and check the sound level before posting: a loud clip in a quiet lobby surprises people. Captions in the video help residents who are hard of hearing.</Tip>
          </SectionBlock>

          <SectionBlock id="test" num="06" title="Testing and fixes">
            <Steps items={[
              { k: '•', text: <><B>To test:</B> post an announcement with a short video and <B>Play with sound</B> ticked, aimed at just that screen. Wait for it to come round in the slideshow.</> },
              { k: '•', text: <><B>Video plays but no sound:</B> on a Windows PC, close every Chrome window (check the system tray too) and start it from the shortcut again. Check the TV and the PC aren't muted.</> },
              { k: '•', text: <><B>No video at all:</B> make sure the screen uses the <B>TV slideshow</B> layout, the announcement is aimed at that screen (or at every screen), and the YouTube video allows embedding.</> },
              { k: '•', text: <><B>Screen is stuck or blank:</B> turn the PC off and on. It starts the signage again by itself.</> },
            ]} />
          </SectionBlock>

          <QuickRefTable rows={[
            ['Add a screen or copy its address', 'Communication → Digital Signage'],
            ['Put a video on the screens', 'Communication → Announcement → Video'],
            ['Turn sound on for a video', 'Announcement → Play with sound'],
            ['Allow sound on a TV, every time', 'Windows Chrome shortcut (section 03)'],
            ['Allow sound for now', 'Click the screen once (section 04)'],
          ]} />
          <GuideFooter label="Digital Signage TVs" />
        </main>
      </div>
    </div>
  )
}
