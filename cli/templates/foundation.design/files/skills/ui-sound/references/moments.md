<!-- construct-placeholder: temporary content, replace before release -->

# Finding the moments

Wire each moment once, in the shared place. Search first, then read the code around each hit. Report each moment with `file:line`.

## Web

### Where to look

```sh
# shared components
rg -l --glob '!node_modules' -e 'export (default )?function Button' -e 'const Button' -e 'forwardRef.*Button' components src app lib
rg -l --glob '!node_modules' -e '@radix-ui/react-(switch|checkbox|dialog|toggle|select|tabs)' -e 'components/ui/(switch|checkbox|dialog|sheet|drawer|select|toggle|sonner|toast)'
# toasts
rg -n --glob '!node_modules' -e "from ['\"]sonner['\"]" -e 'react-hot-toast' -e 'react-toastify' -e 'useToast\(' -e 'toast\.(success|error|message|promise)\('
# submits and results
rg -n --glob '!node_modules' -e 'onSubmit' -e 'handleSubmit\(' -e '"use server"' -e 'useActionState' -e 'useFormStatus' -e 'mutate(Async)?\(' -e 'onSuccess' -e 'onError'
# payments
rg -n --glob '!node_modules' -e 'confirmPayment' -e 'confirmCardPayment' -e 'redirectToCheckout' -e 'checkout.session' -e 'payment_intent' -e '/success'
```

### tap: the shared Button

shadcn/ui or any wrapped button. Play inside the component, before calling the user's handler, and only for real presses.

```tsx
// components/ui/button.tsx
import { sound } from "@/lib/sound/sound";

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, sound: soundProp, onClick, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    // submit buttons stay silent here: the form plays `send`. asChild is usually a <Link>: navigation.
    const moment = soundProp ?? (props.type === "submit" || asChild ? false : "tap");
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        onClick={(e) => {
          if (moment && !props.disabled) sound.play(moment);
          onClick?.(e);
        }}
        {...props}
      />
    );
  },
);
// add `sound?: Moment | false` to ButtonProps
```

The prop is the off switch: `sound={false}` for ghost or icon buttons that only close or navigate. Submit buttons and `asChild` links default to silent, so a submit press plays `send` once (from the form) instead of `tap` and `send` together.

### toggle: Switch, Checkbox, Select, Tabs, segmented

```tsx
// components/ui/switch.tsx (Radix)
<SwitchPrimitives.Root
  onCheckedChange={(checked) => {
    sound.play("toggle");
    props.onCheckedChange?.(checked);
  }}
  {...rest}
/>
```

Same for `Checkbox.onCheckedChange`, `Select.onValueChange`, `ToggleGroup.onValueChange`, `Tabs.onValueChange` (tabs: only if they act like a segmented control, not for page-level tabs that read as navigation). Native: `<input type="checkbox" onChange>` and `<select onChange>`. Play on change, not on click, so keyboard use works and a click that changes nothing stays silent.

### send: form submitted, message sent

react-hook-form:

```tsx
const onSubmit = form.handleSubmit(async (values) => {
  sound.play("send");               // the user's action, immediately
  const res = await save(values);
  sound.play(res.ok ? "success" : "error");
});
```

Only valid submits reach the callback. Invalid ones go to the second argument: `handleSubmit(onValid, () => sound.play("error"))`.

Next.js server actions (React 19):

```tsx
"use client";
const [state, formAction, pending] = useActionState(saveAction, null);
useEffect(() => {
  if (!state) return;                       // not on mount
  sound.play(state.ok ? "success" : "error");
}, [state]);
<form action={(fd) => { sound.play("send"); formAction(fd); }}>…</form>
```

Chat apps: play `send` where the message is committed (the send handler or the optimistic insert), not on Enter keydown in the input.

### success and error: the real outcome

Stripe:

```ts
const { error } = await stripe.confirmPayment({ elements, redirect: "if_required", confirmParams: { return_url } });
if (error) sound.play("error");
else sound.play("success");
```

With a redirect to `return_url`, the success sound belongs on the return page, once, when the PaymentIntent status is `succeeded` (check `redirect_status=succeeded` or fetch the intent). Guard it so a reload does not play it again (for example remove the query param after playing). Do not play it on mount without that check.

TanStack Query: `useMutation({ onSuccess: () => sound.play("success"), onError: () => sound.play("error") })`. SWR or fetch: after `await`, branch on `res.ok`.

Error surfaces: a failed request, a server validation error, a declined card. Not every red text: a field showing "required" while the user types is not an error moment.

### notify: toasts and incoming notifications

Put it in one place: a wrapper around the toast library, or the realtime handler for incoming messages.

```ts
// lib/notify.ts
import { toast } from "sonner";
export const notify = (message: string, opts?: Parameters<typeof toast>[1]) => {
  sound.play("notify");
  return toast(message, opts);
};
```

`toast.success` and `toast.error` that follow an outcome which already played success or error: do not add notify. react-hot-toast and react-toastify: the same wrapper idea. For incoming messages over a socket: play when the message arrives and the window is visible (`document.visibilityState === "visible"`); never for messages loaded with the page.

### open: Dialog, Sheet, Drawer

```tsx
// components/ui/dialog.tsx or sheet.tsx (Radix)
const Dialog = ({ onOpenChange, ...props }: DialogProps) => (
  <DialogPrimitive.Root
    onOpenChange={(open) => {
      if (open) sound.play("open");
      onOpenChange?.(open);
    }}
    {...props}
  />
);
```

`onOpenChange` fires for user-driven opens with Radix's own trigger. For controlled dialogs opened from code (`setOpen(true)`), play next to that call. No sound on close. Native `<dialog>`: play next to `showModal()`.

## SwiftUI

```sh
rg -n -e 'Button\(' -e 'Toggle\(' -e 'Picker\(' -e '\.sheet\(' -e '\.fullScreenCover\(' -e '\.alert\(' -e 'ButtonStyle' -e 'Task \{' -e 'try await' --type swift
```

- tap: one shared `ButtonStyle` (`.buttonStyle(SoundButtonStyle())` at the root, or add the sound in the app's existing style's `makeBody`). Or `.sound(.tap)` on the few primary buttons.
- toggle: `Toggle(...).sound(.toggle, trigger: isOn)`; `Picker(...).sound(.toggle, trigger: selection)`.
- send / success / error: in the view model or the action, after the result.

  ```swift
  Button("Pay") {
      Task {
          do { try await checkout.pay(); Sound.shared.play(.success) }
          catch { Sound.shared.play(.error) }
      }
  }
  .sound(.tap)
  ```
- notify: where the app shows its banner or handles `UNUserNotificationCenterDelegate.willPresent` while in the foreground. Not for push notifications in the background: the system plays those.
- open: `.sheet(isPresented: $show) { … }.sound(.open, trigger: show)` plays on open and close. To play only on open, call `Sound.shared.play(.open)` where `show = true` is set.
- iOS 17+: `.sensoryFeedback` is fine for haptics alone, but do not combine it with the kit on the same moment (double haptics).

## React Native / Expo

```sh
rg -n --glob '!node_modules' -e 'Pressable' -e 'TouchableOpacity' -e '<Switch' -e 'onValueChange' -e 'router.push\(' -e 'presentation: .modal' -e 'Toast.show' -e 'burnt' -e 'onSubmit' -e 'mutate'
```

- tap: the shared `Button` built on `Pressable`. Play in `onPress` (not `onPressIn`, so a press that slides off and cancels stays silent).

  ```tsx
  <Pressable onPress={(e) => { sound.play("tap"); props.onPress?.(e); }} {...rest} />
  ```
- toggle: `<Switch onValueChange={(v) => { sound.play("toggle"); setValue(v); }} />`, segmented controls, pickers.
- send / success / error: after `await` in the submit handler or the mutation callbacks.
- notify: the toast helper (`react-native-toast-message`, `burnt`, `sonner-native`) wrapped once, and `Notifications.addNotificationReceivedListener` for foreground notifications.
- open: expo-router modals (`presentation: "modal"` in `_layout.tsx`): play where you navigate to it, or in the modal screen's first focus with a guard. `@gorhom/bottom-sheet`: play in the code that calls `present()` or `expand()`, not in `onChange` on mount.

## Anti-patterns

- Sound on hover (`onMouseEnter`, `:hover`). It turns moving the mouse into noise.
- Sound on every keystroke (`onChange` of a text input, `onKeyDown`). Typing is not a moment.
- Sound on route change or link click (`router.push`, `<Link>`, `usePathname` effects, `NavigationContainer onStateChange`). Navigation is silent.
- Sound on mount or load (`useEffect(() => play(...), [])`, `onAppear`, `viewDidLoad`, a toast shown on page load, a success sound on a page that a reload can show again).
- Sound on scroll, drag, resize, focus or blur.
- Double fire from nested handlers: a Button inside a clickable Card that also plays; an `onClick` on both the button and its icon; the Button plays `tap` and the form's `onSubmit` plays `send` for the same press; React StrictMode effects running twice in development (do not play in effects that run on mount).
- `success` on the click instead of the result. If the request fails, the user heard success.
- Playing the same take every time (a hard-coded file, or `new Audio(url).play()`). Use the kit: it rotates the 4 takes.
- A new kit or AudioContext per click. Use the singleton.
- Raising the volume, or a sound longer than the action. The moments should sit under the interface.
