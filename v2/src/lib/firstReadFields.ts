/**
 * What each side's first screen draws of the server's first reads (lib/firstReads.ts). Nothing else goes into the
 * document: a case carries its client's details and a profile the keys to its person's Google account and devices.
 * A part that draws another field names it here. "all" is the whole answer; a map keeps the named fields, each cut
 * by its own shape, and cuts every item of a list the same way; "set" keeps only that there is a value.
 */
export type Shape = "all" | "set" | { readonly [field: string]: Shape };

const fields = (names: string, nested: Record<string, Shape> = {}): Record<string, Shape> => ({
  ...Object.fromEntries(names.split(" ").filter(Boolean).map((n) => [n, "all" as const])),
  ...nested,
});

/** Who's signed in, and the profile's part in which side they're on: what the dashboard's own heading reads. */
const PERSON = "_id _creationTime name";
const PROFILE = "_id _creationTime createdAt jobTitle";
/** And what "How did you hear about us?" reads to know whether to ask: of how they found the site, only the answer. */
const QUESTION = "analyticsOff";
const QUESTION_CUT = { foundUs: fields("heard") };

/**
 * A waiting person's own case: their dates, the numbers the screen prints and what the road is worked from. Held back:
 * the FEIN, internal numbers, wages, ad and recruitment text, notes, tags, documents, job description, calendar ids,
 * alert bookkeeping and the row's own history (lib/__tests__/first-reads.test.ts keeps every field of the table in
 * one list or the other).
 */
const OWN_CASE =
  "_id _creationTime " +
  "caseNumber employerName beneficiaryIdentifier positionTitle jobOrderState caseStatus progressStatus " +
  "progressStatusOverride isSample liveStatus liveStatusSeenAt liveStatusChangedAt liveStatusIsFinal dolFiledOn " +
  "watchEnabled pwdFilingDate pwdDeterminationDate pwdExpirationDate pwdRfiReceivedDate pwdRfiDueDate " +
  "pwdRfiSubmittedDate pwdCaseNumber jobOrderStartDate jobOrderEndDate sundayAdFirstDate sundayAdSecondDate " +
  "sundayAdSecondInJournal noSundayPaper additionalRecruitmentStartDate additionalRecruitmentEndDate " +
  "recruitmentStartDate recruitmentEndDate filingWindowOpens filingWindowCloses recruitmentWindowCloses " +
  "isProfessionalOccupation noticeOfFilingStartDate noticeOfFilingEndDate eta9089FilingDate eta9089AuditDate " +
  "eta9089AuditDueDate eta9089AuditResponseDate eta9089CertificationDate eta9089CertificationFrom " +
  "dolCertificationDate eta9089DenialDate eta9089ReconsiderationDate eta9089ReconsiderationDeniedDate " +
  "eta9089BalcaRequestDate eta9089ExpirationDate eta9089CaseNumber i140FilingDate i140ReceiptDate " +
  "i140ReceiptNumber i140ApprovalDate i140DenialDate i140Category i140PremiumProcessing i140I907ReceivedDate " +
  "retainedPriorityDate i140ServiceCenter caseBasis familyCategory householdOf householdRole derivative ownRoad " +
  "ownVisa ownCase receiptChecks i130FilingDate i130ReceiptDate i130ReceiptNumber i130ApprovalDate i130DenialDate " +
  "greenCardPath ebCategory caseType lcaFilingDate lcaCertificationDate lcaStartDate lcaEndDate h1bFilingDate " +
  "h1bApprovalDate h1bDenialDate h1bStartDate h1bEndDate h1bFirstStatusDate h1bExtensionFilingDate " +
  "h1bJobEndedDate h2DateOfNeed h2EndDate h2JobOrderDate h2ApplicationDate h2DeficiencyDate " +
  "h2DeficiencyResponseDate h2DenialDate h2ReviewRequestDate h2RecruitmentReportDue h2CertificationDate " +
  "h2PetitionFilingDate h2PetitionApprovalDate h2FirstStatusDate h2JobEndedDate lcaCaseNumber h1bReceiptNumber " +
  "h2CaseNumber h2ReceiptNumber h1bRecapturedDays countryOfBirth chargeabilityCountry premiumStartDate " +
  "i485FilingDate i485ReceiptDate i485ReceiptNumber i485jReceiptNumber i485BiometricsDate i485InterviewDate " +
  "i485TransferDate i485ApprovalDate i485DenialDate eadFilingDate eadReceiptNumber eadApprovalDate " +
  "eadExpirationDate eadBiometricsDate eadReceivedDate apFilingDate apReceiptNumber apApprovalDate " +
  "apExpirationDate apBiometricsDate apReceivedDate petitionRevokedDate eadDenialDate apDenialDate " +
  "eta9089BalcaDecisionDate h2PetitionDenialDate nvcSentDate nvcReceivedDate nvcWelcomeLetterDate nvcFeesPaidDate " +
  "ds260SubmittedDate nvcDocumentarilyCompleteDate consularInterviewLetterDate consularInterviewDate " +
  "consularAdminProcessingDate consularPost visaIssuedDate usEntryDate cardProducedDate cardReceivedDate " +
  "immigrationCourt i589FilingDate i589ReceiptNumber asylumOffice asylumInterviewDate asylumDecisionDate " +
  "asylumJudgeDecisionDate asylumRemandDate asylumOfficeOutcome noticeToAppearDate judgeOutcome visaRefusalDate " +
  "visaRefusalGround petitionKind pwdRedeterminationAskedDate pwdRedeterminationAnsweredDate " +
  "pwdRedeterminationOutcome pwdDirectorAskedDate pwdDirectorAnsweredDate pwdDirectorOutcome pwdBalcaAskedDate " +
  "pwdBalcaAnsweredDate pwdBalcaOutcome supervisedNoticeDate supervisedAdDueDate supervisedAdSentDate " +
  "supervisedReportAskedDate supervisedReportDueDate supervisedReportSentDate i730ReceiptNumber i730FilingDate " +
  "i730ApprovalDate i730DenialDate asylumBiometricsDate i130InterviewDate i907ReceiptNumber tpsCountry " +
  "i821ReceiptNumber i821FilingDate i821BiometricsDate i821ApprovalDate i821DenialDate tpsReregistrationDate " +
  "i821dReceiptNumber dacaRequestType i821dFilingDate i821dBiometricsDate i821dApprovalDate i821dDenialDate " +
  "dacaExpirationDate dacaRenewalFilingDate n400ReceiptNumber n400FilingDate n400BiometricsDate n400InterviewDate " +
  "n400ApprovalDate n400DenialDate n400OathDate residentSinceDate naturalizationPath n400MarriageDate " +
  "n400SpouseCitizenDate o1ReceiptNumber o1FilingDate o1Premium o1RfeIssuedDate o1RfeResponseDate o1ApprovalDate " +
  "o1DenialDate o1StatusPath o1VisaIssuedDate o1ValidFromDate o1ValidUntilDate o1ExtensionFilingDate " +
  "optReceiptNumber optCategory optFilingDate optApprovalDate optDenialDate optCardReceivedDate optStartDate " +
  "optEndDate optEmploymentStartDate optEmploymentEndDate optUnemploymentDaysBefore optTrainingPlanDate " +
  "optValidation6Date optValidation12Date optEvaluation12Date optValidation18Date optValidation24Date " +
  "optEvaluationFinalDate i751ReceiptNumber i751FilingDate i751BiometricsDate i751InterviewDate i751ApprovalDate " +
  "i751DenialDate otherForm otherClass otherReceiptNumber otherFilingDate otherBiometricsDate otherRfeDate " +
  "otherInterviewDate otherApprovalDate otherDenialDate h4ReceiptNumber h4StatusOnly h4Basis h4FilingDate " +
  "h4ApprovalDate h4DenialDate h4CardReceivedDate h4CardEndDate h4RenewalFilingDate k1ReceiptNumber k1FilingDate " +
  "k1ApprovalDate k1DenialDate k1NvcReceivedDate k1InterviewDate k1VisaIssuedDate k1EntryDate k1MarriageDate " +
  "conditionalCardEndDate i485FieldOffice nvcCaseNumber roadName passportExpirationDate i94ExpirationDate " +
  "visaStampExpirationDate i539ReceiptNumber i539FilingDate i539BiometricsDate i539RfeDate i539RfeDueDate " +
  "i539RfeAnsweredDate i539ApprovalDate i539DenialDate duplicateOf";

/** The entries a case holds as lists, cut to their days: their titles, descriptions and notes stay behind. */
const OWN_CASE_LISTS = {
  rfiEntries: fields("id receivedDate responseDueDate responseSubmittedDate createdAt"),
  rfeEntries: fields("id receivedDate responseDueDate responseSubmittedDate createdAt form notice"),
  additionalRecruitmentMethods: fields("method date startDate endDate", { subEntries: fields("date") }),
  courtHearings: fields("id date kind adjournment"),
};

/**
 * What a case page's opening draws (app/(authenticated)/cases/[id]/CaseOpening.tsx): the name and badges, and the dates
 * and states what's next or late is worked from. A number the road only asks about (PRESENCE) travels as "set", never
 * as itself; notes, documents, tax numbers, wages, job descriptions, tags and ids of people don't travel at all
 * (lib/__tests__/first-reads.test.ts draws each kind of case from the cut and the whole, and they read the same).
 */
const OPENING_CASE =
  "_id isSample colleague " +
  "caseNumber employerName beneficiaryIdentifier positionTitle caseStatus progressStatus progressStatusOverride " +
  "watchEnabled liveStatus liveStatusIsFinal liveStatusSeenAt liveStatusChangedAt dolFiledOn pwdFilingDate pwdDeterminationDate pwdExpirationDate pwdRfiReceivedDate pwdRfiDueDate " +
  "pwdRfiSubmittedDate jobOrderStartDate jobOrderEndDate sundayAdFirstDate sundayAdSecondDate noSundayPaper " +
  "additionalRecruitmentStartDate additionalRecruitmentEndDate recruitmentStartDate recruitmentEndDate " +
  "filingWindowOpens filingWindowCloses recruitmentWindowCloses isProfessionalOccupation " +
  "noticeOfFilingStartDate noticeOfFilingEndDate eta9089FilingDate eta9089AuditDate eta9089AuditDueDate " +
  "eta9089AuditResponseDate eta9089CertificationDate eta9089DenialDate eta9089ReconsiderationDate " +
  "eta9089ReconsiderationDeniedDate eta9089BalcaRequestDate eta9089ExpirationDate i140FilingDate " +
  "i140ReceiptDate i140ApprovalDate i140DenialDate i140Category i140I907ReceivedDate retainedPriorityDate " +
  "caseBasis familyCategory otherForm otherClass householdRole derivative ownRoad ownVisa ownCase i130FilingDate i130ReceiptDate " +
  "i130ApprovalDate i130DenialDate greenCardPath ebCategory caseType lcaFilingDate lcaCertificationDate " +
  "lcaStartDate h1bFilingDate h1bApprovalDate h1bDenialDate h1bStartDate h1bEndDate h1bFirstStatusDate " +
  "h1bExtensionFilingDate h1bJobEndedDate h2DateOfNeed h2EndDate h2JobOrderDate h2ApplicationDate " +
  "h2DeficiencyDate h2DeficiencyResponseDate h2DenialDate h2ReviewRequestDate h2CertificationDate " +
  "h2PetitionFilingDate h2PetitionApprovalDate h2FirstStatusDate h2JobEndedDate h1bRecapturedDays " +
  "countryOfBirth chargeabilityCountry premiumStartDate i485FilingDate i485ReceiptDate i485BiometricsDate " +
  "i485InterviewDate i485TransferDate i485ApprovalDate i485DenialDate eadFilingDate eadApprovalDate " +
  "eadExpirationDate eadBiometricsDate eadReceivedDate apFilingDate apApprovalDate apExpirationDate " +
  "apBiometricsDate apReceivedDate petitionRevokedDate eadDenialDate apDenialDate eta9089BalcaDecisionDate " +
  "h2PetitionDenialDate nvcSentDate nvcReceivedDate nvcWelcomeLetterDate nvcFeesPaidDate ds260SubmittedDate " +
  "nvcDocumentarilyCompleteDate consularInterviewLetterDate consularInterviewDate consularAdminProcessingDate " +
  "visaIssuedDate usEntryDate cardProducedDate cardReceivedDate i589FilingDate asylumInterviewDate " +
  "asylumDecisionDate visaRefusalDate pwdRedeterminationAnsweredDate pwdRedeterminationOutcome " +
  "pwdBalcaAnsweredDate pwdBalcaOutcome supervisedNoticeDate supervisedAdDueDate supervisedAdSentDate " +
  "supervisedReportDueDate supervisedReportSentDate i730FilingDate i730ApprovalDate i730DenialDate " +
  "asylumBiometricsDate i130InterviewDate i821FilingDate i821BiometricsDate i821ApprovalDate i821DenialDate " +
  "tpsReregistrationDate i821dFilingDate i821dBiometricsDate i821dApprovalDate i821dDenialDate " +
  "dacaExpirationDate dacaRenewalFilingDate n400FilingDate n400BiometricsDate n400InterviewDate " +
  "n400ApprovalDate n400DenialDate n400OathDate residentSinceDate o1FilingDate o1RfeIssuedDate " +
  "o1RfeResponseDate o1ApprovalDate o1DenialDate o1VisaIssuedDate o1ValidFromDate o1ValidUntilDate " +
  "o1ExtensionFilingDate optFilingDate optApprovalDate optDenialDate optCardReceivedDate optStartDate " +
  "optEndDate optEmploymentStartDate optEmploymentEndDate i751FilingDate i751BiometricsDate i751InterviewDate " +
  "i751ApprovalDate i751DenialDate otherFilingDate otherBiometricsDate otherRfeDate otherInterviewDate " +
  "otherApprovalDate otherDenialDate h4StatusOnly h4FilingDate h4ApprovalDate h4DenialDate h4CardReceivedDate " +
  "h4CardEndDate h4RenewalFilingDate k1FilingDate k1ApprovalDate k1DenialDate k1NvcReceivedDate k1InterviewDate " +
  "k1VisaIssuedDate k1EntryDate k1MarriageDate conditionalCardEndDate roadName passportExpirationDate " +
  "i94ExpirationDate visaStampExpirationDate i539FilingDate i539BiometricsDate i539RfeDate i539RfeDueDate " +
  "i539RfeAnsweredDate i539ApprovalDate i539DenialDate";
const PRESENCE =
  "pwdCaseNumber eta9089CaseNumber i140ReceiptNumber i130ReceiptNumber lcaCaseNumber h1bReceiptNumber " +
  "h2ReceiptNumber i485ReceiptNumber i485jReceiptNumber eadReceiptNumber apReceiptNumber i589ReceiptNumber " +
  "i821ReceiptNumber i821dReceiptNumber n400ReceiptNumber o1ReceiptNumber optReceiptNumber i751ReceiptNumber " +
  "otherReceiptNumber h4ReceiptNumber k1ReceiptNumber nvcCaseNumber consularPost i539ReceiptNumber householdOf " +
  "recruitmentNotes";

const OPENING: Shape = {
  ...fields(OPENING_CASE, OWN_CASE_LISTS),
  ...Object.fromEntries(PRESENCE.split(" ").map((n) => [n, "set" as const])),
};

/** One date of the deadlines board, as "Your dates" draws it. */
const DATE_ROW = fields("caseId type label dueDate daysUntil employerName beneficiaryName roadName ownTitle adName noteId");

const alert = (names: string): Shape => fields(`confirmed active ${names}`);

export const DRAWN: Readonly<Record<"managing" | "waiting", Readonly<Record<string, Shape>>>> = {
  managing: {
    "users:currentUser": fields(PERSON),
    "users:currentUserProfile": fields(`${PROFILE} ${QUESTION}`, QUESTION_CUT),
    "policyConsent:myStatus": "all",
    "dashboard:getSummary": "all",
    "dashboard:getDeadlines": "all",
    "cases:list": fields("isSample"),
    "cases:get": OPENING,
    // Only whether there's a team, for the place of "Who has it".
    "teamCases:people": { people: "set" },
  },
  waiting: {
    "users:currentUser": fields(PERSON),
    "users:currentUserProfile": fields(`${PROFILE} ${QUESTION} emailNotificationsEnabled emailStatusUpdates watchSavedCases roadAsk`, QUESTION_CUT),
    "policyConsent:myStatus": "all",
    "dashboard:getSummary": "all",
    "cases:get": OPENING,
    "cases:list": fields(OWN_CASE, OWN_CASE_LISTS),
    "dashboard:getDeadlines": fields("", { overdue: DATE_ROW, thisWeek: DATE_ROW, thisMonth: DATE_ROW, later: DATE_ROW }),
    // No address: the account's email stays with Convex.
    "caseReceipts:mine": fields("verified canWatch", {
      receipts: fields("caseId field form receipt watch days"),
      followed: fields("receipt watch"),
    }),
    "emailPrefs:mine": fields("", {
      queueAlerts: alert("filingMonth"),
      caseAlerts: alert("caseNumber"),
      uscisAlerts: alert("receipt"),
      bulletinAlerts: alert("category country chart"),
      // What a named follow is told by (convex/lib/followKinds.ts namedFollow).
      employerAlerts: alert("slug employerName scope jobTitle jobState jobSays"),
      blockAlerts: alert("block"),
      monthAlerts: alert("form month"),
      postedAlerts: alert("label what"),
      policyAlerts: alert("what"),
    }),
    "uscisAccountReads:noticesMine": fields("caseId notices"),
  },
};
