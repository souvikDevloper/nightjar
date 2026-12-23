# 69 test files moved. 6 need you.

![The night in four drawings](strip.svg)

## Needs you
- **src/__tests__/devtools.server.test.tsx** (stopped by the proof): same-tests: Missing: DevTool &gt; render on the server without accessing window
- **src/__tests__/watch.server.test.tsx** (stopped by the proof): same-tests: Missing: Watch with SSR &gt; be rendered correctly
- **src/__tests__/formStateSubscribe.server.test.tsx** (stopped by the proof): same-tests: Missing: FormStateSubscribe with SSR &gt; render correctly
- **src/__tests__/controller.server.test.tsx** (stopped by the proof): same-tests: Missing: Controller with SSR &gt; render correctly with as with component
- **src/__tests__/useFormContext.server.test.tsx** (stopped by the proof): same-tests: Missing: FormProvider &gt; work correctly with Controller, useWatch, useFormState.
- **src/__tests__/useForm.server.test.tsx** (stopped by the proof): same-tests: Missing: useForm with SSR &gt; display error with errors prop, useForm with SSR &gt; not output error, useForm with SSR &gt; not pass down constrained API for server side rendering, useForm with SSR &gt; only output the required attribute …

## Read these first
They passed every check, but lines changed beyond imports and `jest` to `vi`.
- [src/__tests__/utils/live.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/38): 12 lines rewritten
- [src/__tests__/logic/unsetEmptyArray.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/29): 8 lines rewritten

## The night in numbers
- Test files moved: 69 of 129
- Tests in them: 258
- Planted bugs caught again: 259
- Sent back for repair: 12
- Not reached: 54
- Time: 09:46 to 15:53, 6 h 6 min
- Spent: $3.43, of which Tirion $3.37 and Omega's agents $0.06
- Paused to keep the pace: 205 min

## What went wrong
- devtools.server.test.tsx was sent back 2 times: same-tests: Missing: DevTool &gt; render on the server without accessing window; same-tests: Missing: DevTool &gt; render on the server without accessing window
- watch.server.test.tsx was sent back 2 times: same-tests: Missing: Watch with SSR &gt; be rendered correctly; same-tests: Missing: Watch with SSR &gt; be rendered correctly
- formStateSubscribe.server.test.tsx was sent back 2 times: same-tests: Missing: FormStateSubscribe with SSR &gt; render correctly; same-tests: Missing: FormStateSubscribe with SSR &gt; render correctly
- controller.server.test.tsx was sent back 2 times: same-tests: Missing: Controller with SSR &gt; render correctly with as with component; same-tests: Missing: Controller with SSR &gt; render correctly with as with component
- useFormContext.server.test.tsx was sent back 2 times: same-tests: Missing: FormProvider &gt; work correctly with Controller, useWatch, useFormState.; same-tests: Missing: FormProvider &gt; work correctly with Controller, useWatch, useFormState.
- useForm.server.test.tsx was sent back 2 times: same-tests: Missing: useForm with SSR &gt; display error with errors prop, useForm with SSR &gt; not output error, useForm with SSR &gt; not pass down constrained API for server side rendering, useForm with SSR &gt; only output the required attribute …; same-tests: Missing: useForm with SSR &gt; display error with errors prop, useForm with SSR &gt; not output error, useForm with SSR &gt; not pass down constrained API for server side rendering, useForm with SSR &gt; only output the required attribute …

## What the checks could not show
For 17 of the 69 moved files Jest noticed none of the planted bugs, so that check proved nothing for them. The other checks passed.

## All moved files
| File | Tests | Bugs caught | Repairs | Cost |
| --- | --- | --- | --- | --- |
| [src/__tests__/utils/isCheckBoxInput.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/10) | 1 | 1 | 0 | $0.03 |
| [src/__tests__/utils/noop.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/11) | 2 | 0 | 0 | $0.03 |
| [src/__tests__/utils/isMultipleSelect.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/12) | 1 | 1 | 0 | $0.03 |
| [src/__tests__/logic/getFieldValueAs.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/13) | 1 | 0 | 0 | $0.03 |
| [src/__tests__/utils/isFileList.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/14) | 2 | 1 | 0 | $0.03 |
| [src/__tests__/utils/objectHasFunction.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/15) | 1 | 4 | 0 | $0.03 |
| [src/__tests__/utils/isKey.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/16) | 2 | 0 | 0 | $0.03 |
| [src/__tests__/utils/compact.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/17) | 1 | 0 | 0 | $0.04 |
| [src/__tests__/logic/getFocusFieldName.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/18) | 1 | 2 | 0 | $0.03 |
| [src/__tests__/utils/isUndefined.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/19) | 2 | 1 | 0 | $0.03 |
| [src/__tests__/logic/getValueAndMessage.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/20) | 1 | 3 | 0 | $0.03 |
| [src/__tests__/utils/convertToArrayPayload.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/21) | 2 | 0 | 0 | $0.03 |
| [src/__tests__/utils/isNullOrUndefined.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/22) | 2 | 0 | 0 | $0.04 |
| [src/__tests__/utils/isRadioOrCheckbox.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/23) | 2 | 3 | 0 | $0.03 |
| [src/__tests__/utils/isBoolean.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/24) | 2 | 1 | 0 | $0.03 |
| [src/__tests__/logic/generateId.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/25) | 3 | 1 | 0 | $0.03 |
| [src/__tests__/utils/isFunction.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/26) | 2 | 1 | 0 | $0.03 |
| [src/__tests__/utils/isObject.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/27) | 2 | 2 | 0 | $0.03 |
| [src/__tests__/utils/stringToPath.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/28) | 1 | 0 | 0 | $0.03 |
| [src/__tests__/logic/unsetEmptyArray.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/29) | 2 | 4 | 0 | $0.06 |
| [src/__tests__/utils/isEmptyObject.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/30) | 2 | 3 | 0 | $0.03 |
| [src/__tests__/utils/isString.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/31) | 3 | 1 | 0 | $0.03 |
| [src/__tests__/utils/fillEmptyArray.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/32) | 2 | 0 | 0 | $0.03 |
| [src/__tests__/logic/getRuleValue.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/33) | 2 | 3 | 0 | $0.03 |
| [src/__tests__/utils/isTraversable.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/34) | 2 | 7 | 0 | $0.03 |
| [src/__tests__/missingControl.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/35) | 4 | 6 | 0 | $0.04 |
| [src/__tests__/isPlainObject.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/36) | 1 | 3 | 0 | $0.03 |
| [src/__tests__/utils/isPrimitive.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/37) | 8 | 2 | 0 | $0.03 |
| [src/__tests__/utils/live.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/38) | 3 | 1 | 0 | $0.09 |
| [src/__tests__/logic/getEventValue.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/39) | 2 | 5 | 0 | $0.03 |
| [src/__tests__/utils/formData.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/40) | 2 | 8 | 0 | $0.03 |
| [src/__tests__/utils/update.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/41) | 3 | 0 | 0 | $0.03 |
| [src/__tests__/controller.reset-blur.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/42) | 1 | 9 | 0 | $0.07 |
| [src/__tests__/logic/getValidateError.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/43) | 4 | 2 | 0 | $0.03 |
| [src/__tests__/utils/cloneObject.sparse.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/44) | 4 | 12 | 0 | $0.03 |
| [src/__tests__/logic/getRadioValue.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/45) | 3 | 1 | 0 | $0.03 |
| [src/__tests__/logic/getValidationModes.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/46) | 1 | 0 | 0 | $0.03 |
| [src/__tests__/utils/validationModeChecker.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/47) | 1 | 0 | 0 | $0.03 |
| [src/__tests__/utils/set.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/48) | 2 | 5 | 0 | $0.04 |
| [src/__tests__/utils/swap.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/49) | 3 | 0 | 0 | $0.04 |
| [src/__tests__/nested-null.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/50) | 2 | 10 | 0 | $0.04 |
| [src/__tests__/logic/shouldSubscribeByName.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/51) | 2 | 6 | 0 | $0.03 |
| [src/__tests__/utils/move.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/52) | 5 | 4 | 0 | $0.04 |
| [src/__tests__/useWatch.nativeReset.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/53) | 3 | 11 | 0 | $0.04 |
| [src/__tests__/utils/has.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/54) | 5 | 6 | 0 | $0.04 |
| [src/__tests__/logic/isNameInFieldArray.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/55) | 2 | 1 | 0 | $0.04 |
| [src/__tests__/utils/json.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/56) | 8 | 0 | 0 | $0.04 |
| [src/__tests__/utils/prepend.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/57) | 3 | 0 | 0 | $0.04 |
| [src/__tests__/logic/collectDirtyFieldNames.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/58) | 8 | 12 | 0 | $0.04 |
| [src/__tests__/logic/hasPromiseValidation.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/59) | 6 | 9 | 0 | $0.04 |
| [src/__tests__/logic/getFieldValue.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/60) | 7 | 8 | 0 | $0.05 |
| [src/__tests__/useFieldArray/nullDefault.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/61) | 1 | 12 | 0 | $0.04 |
| [src/__tests__/utils/append.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/62) | 10 | 0 | 0 | $0.04 |
| [src/__tests__/logic/appendErrors.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/63) | 3 | 0 | 0 | $0.04 |
| [src/__tests__/utils/insert.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/64) | 6 | 0 | 0 | $0.04 |
| [src/__tests__/utils/extractFormValues.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/65) | 7 | 4 | 0 | $0.04 |
| [src/__tests__/logic/shouldRenderFormState.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/66) | 8 | 2 | 0 | $0.04 |
| [src/__tests__/useFieldArray/staleValidation.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/67) | 4 | 7 | 0 | $0.04 |
| [src/__tests__/useForm/unregisterParentDisabled.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/68) | 5 | 12 | 0 | $0.05 |
| [src/__tests__/utils/get.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/69) | 9 | 4 | 0 | $0.04 |
| [src/__tests__/logic/getResolverOptions.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/70) | 4 | 9 | 0 | $0.15 |
| [src/__tests__/logic/hasValidation.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/71) | 12 | 2 | 0 | $0.04 |
| [src/__tests__/logic/skipValidation.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/72) | 10 | 6 | 0 | $0.03 |
| [src/__tests__/utils/remove.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/73) | 5 | 2 | 0 | $0.04 |
| [src/__tests__/disabledRadioFocus.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/74) | 5 | 10 | 0 | $0.04 |
| [src/__tests__/logic/isWatched.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/75) | 6 | 4 | 0 | $0.05 |
| [src/__tests__/utils/createSubject.test.ts](https://github.com/souvikDevloper/react-hook-form/pull/76) | 10 | 4 | 0 | $0.04 |
| [src/__tests__/async-root-ownership.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/77) | 6 | 9 | 0 | $0.13 |
| [src/__tests__/devtools.test.tsx](https://github.com/souvikDevloper/react-hook-form/pull/78) | 10 | 12 | 0 | $0.04 |

Times are in Asia/Calcutta.