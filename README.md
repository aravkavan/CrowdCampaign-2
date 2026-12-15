### In plain words: one finding, start to finish

Example from a real run: *"Oakley and Action Bronson's Baklava launch apparel and eyewear collection."*

1. **Orchestrator (the manager)** reads the campaign's topic and sends the researcher a job:
   "find the top K new things about this topic", with a budget (model calls, page downloads, tokens, time).
2. **Researcher (the reporter)** searches the web, opens the article about the Oakley × Baklava collection,
   and writes a finding: a title, a short summary, and 1 to 3 **claims**. Each claim is one fact with the
   article's link (for example, that the two brands launched the collection).
3. **Orchestrator** sends the verifier **only** each claim's text and link, never the researcher's title,
   summary or the page it read, so the verifier can't just agree with the researcher.
4. **Verifier (the fact-checker)** opens the link **itself**, asks its model whether the page says the claim,
   and then **code** checks that the quoted excerpt is really on the page. Each claim gets a label:
   - **Supported**: the page says it (the excerpt is shown as evidence)
   - **Unsupported**: the page does not say it
   - **Unreachable**: the page could not be opened (blocked, failed, or not allowed)
5. **Orchestrator** puts the finding and the labels together, compares with the last run
   (**New** / **Still in top K** / **Dropped**), and saves the run in the app's database.
6. **The Market intel page** shows it: the title and summary come from the researcher, the label and evidence
   under each claim come from the verifier, and the New tag, run number and run history come from the
   orchestrator. A claim the verifier never checked (it was down, or over the cap) shows as **Unverified**.

In one line: the **researcher finds**, the **verifier checks**, the **orchestrator manages and saves**.
